//! Generic image scenes: a canvas plus an ordered list of layers (rectangles, text, images).
//!
//! The caller (TypeScript) resolves every dynamic value before calling: this module only draws.
//! Pure Rust, no Node-API: tested alone with `cargo test`.

use std::fmt;
use std::io::Cursor;

use image::imageops::FilterType;
use image::{ImageReader, Limits};
use tiny_skia::{Color, IntSize, Pixmap, PixmapPaint, Transform};

use crate::card::shapes::{fill_rounded, rounded_rect};
use crate::card::text::{clean, draw_text, fit_text, load_font, text_width};

/// Smallest and largest accepted canvas side, in pixels.
pub const MIN_SIDE: u32 = 16;
/// See [`MIN_SIDE`].
pub const MAX_SIDE: u32 = 2048;
/// Maximum number of layers in a scene.
pub const MAX_LAYERS: usize = 64;
/// Maximum size of one encoded image layer.
pub const MAX_IMAGE_BYTES: usize = 2 * 1024 * 1024;
/// Maximum number of characters of a text layer.
pub const MAX_TEXT_CHARS: usize = 500;
const MAX_ALLOC_BYTES: u64 = 64 * 1024 * 1024;

/// Horizontal anchor of a text layer relative to its `x`.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Align {
    /// Text starts at `x`.
    Left,
    /// Text is centered on `x`.
    Center,
    /// Text ends at `x`.
    Right,
}

/// One drawable element, painted in list order.
#[derive(Debug, Clone)]
pub enum Layer {
    /// Filled rounded rectangle.
    Rect {
        /// Left edge.
        x: f32,
        /// Top edge.
        y: f32,
        /// Width.
        w: f32,
        /// Height.
        h: f32,
        /// Corner radius.
        radius: f32,
        /// RGBA color.
        color: [u8; 4],
    },
    /// One line of text; `y` is the baseline.
    Text {
        /// Text to draw (control characters become spaces).
        text: String,
        /// Anchor, see [`Align`].
        x: f32,
        /// Baseline.
        y: f32,
        /// Font size in pixels.
        size: f32,
        /// RGBA color.
        color: [u8; 4],
        /// Horizontal anchor.
        align: Align,
        /// Truncates with an ellipsis beyond this width.
        max_width: Option<f32>,
    },
    /// Encoded image (PNG, JPEG, WebP) covering the box (center-cropped); unreadable images are skipped.
    Image {
        /// Left edge.
        x: f32,
        /// Top edge.
        y: f32,
        /// Width.
        w: f32,
        /// Height.
        h: f32,
        /// Corner radius (half of the side makes a circle).
        radius: f32,
        /// Encoded bytes.
        data: Vec<u8>,
    },
}

/// A whole image.
#[derive(Debug, Clone)]
pub struct SceneSpec {
    /// Canvas width.
    pub width: u32,
    /// Canvas height.
    pub height: u32,
    /// Background RGBA color.
    pub background: [u8; 4],
    /// Layers, bottom first.
    pub layers: Vec<Layer>,
}

/// Validation or rendering failure.
#[derive(Debug, PartialEq, Eq)]
pub enum SceneError {
    /// Canvas side outside [`MIN_SIDE`]..=[`MAX_SIDE`].
    InvalidSize(u32, u32),
    /// More than [`MAX_LAYERS`] layers.
    TooManyLayers(usize),
    /// A layer value is out of range.
    InvalidLayer(String),
    /// Internal drawing or encoding failure.
    Render(String),
}

impl fmt::Display for SceneError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::InvalidSize(w, h) => {
                write!(f, "Canvas must be {MIN_SIDE}-{MAX_SIDE} px per side, got {w}x{h}.")
            }
            Self::TooManyLayers(n) => write!(f, "At most {MAX_LAYERS} layers, got {n}."),
            Self::InvalidLayer(reason) => write!(f, "Invalid layer: {reason}"),
            Self::Render(reason) => write!(f, "Scene rendering failed: {reason}"),
        }
    }
}

impl std::error::Error for SceneError {}

fn render_error(error: impl fmt::Display) -> SceneError {
    SceneError::Render(error.to_string())
}

fn validate(spec: &SceneSpec) -> Result<(), SceneError> {
    let side = MIN_SIDE..=MAX_SIDE;

    if !side.contains(&spec.width) || !side.contains(&spec.height) {
        return Err(SceneError::InvalidSize(spec.width, spec.height));
    }

    if spec.layers.len() > MAX_LAYERS {
        return Err(SceneError::TooManyLayers(spec.layers.len()));
    }

    let finite = |values: &[f32]| values.iter().all(|v| v.is_finite());

    for layer in &spec.layers {
        let ok = match layer {
            Layer::Rect { x, y, w, h, radius, .. } | Layer::Image { x, y, w, h, radius, .. } => {
                finite(&[*x, *y, *w, *h, *radius]) && *w > 0.0 && *h > 0.0 && *radius >= 0.0
            }
            Layer::Text { x, y, size, max_width, .. } => {
                finite(&[*x, *y, *size, max_width.unwrap_or(0.0)])
                    && (1.0..=512.0).contains(size)
                    && max_width.is_none_or(|m| m > 0.0)
            }
        };

        if !ok {
            return Err(SceneError::InvalidLayer("coordinates or sizes out of range".into()));
        }

        if let Layer::Text { text, .. } = layer
            && text.chars().count() > MAX_TEXT_CHARS
        {
            return Err(SceneError::InvalidLayer(format!("text longer than {MAX_TEXT_CHARS} characters")));
        }
    }

    Ok(())
}

/// Draws the scene and returns the bytes of a PNG.
///
/// # Errors
///
/// Fails when the spec is out of limits or the drawing/encoding fails. An unreadable image layer is skipped.
pub fn render(spec: &SceneSpec) -> Result<Vec<u8>, SceneError> {
    validate(spec)?;

    let font = load_font().map_err(render_error)?;
    let mut pixmap = Pixmap::new(spec.width, spec.height)
        .ok_or_else(|| SceneError::Render("could not allocate the canvas".into()))?;
    let [r, g, b, a] = spec.background;

    pixmap.fill(Color::from_rgba8(r, g, b, a));

    for layer in &spec.layers {
        match layer {
            Layer::Rect { x, y, w, h, radius, color } => {
                fill_rounded(&mut pixmap, (*x, *y, *w, *h), *radius, *color).map_err(render_error)?;
            }
            Layer::Text { text, x, y, size, color, align, max_width } => {
                let mut line = clean(text);

                if let Some(max) = max_width {
                    line = fit_text(&font, *size, &line, *max);
                }

                let width = text_width(&font, *size, &line);
                let left = match align {
                    Align::Left => *x,
                    Align::Center => x - width / 2.0,
                    Align::Right => x - width,
                };

                draw_text(&mut pixmap, &font, &line, (left, *y), *size, *color);
            }
            Layer::Image { x, y, w, h, radius, data } => {
                draw_image(&mut pixmap, (*x, *y, *w, *h), *radius, data)?;
            }
        }
    }

    pixmap.encode_png().map_err(render_error)
}

fn decode(bytes: &[u8], width: u32, height: u32) -> Option<Pixmap> {
    if bytes.is_empty() || bytes.len() > MAX_IMAGE_BYTES {
        return None;
    }

    let mut reader = ImageReader::new(Cursor::new(bytes)).with_guessed_format().ok()?;
    let mut limits = Limits::default();
    limits.max_image_width = Some(MAX_SIDE * 2);
    limits.max_image_height = Some(MAX_SIDE * 2);
    limits.max_alloc = Some(MAX_ALLOC_BYTES);
    reader.limits(limits);

    let image = reader.decode().ok()?.to_rgba8();
    let (iw, ih) = image.dimensions();
    // Cover: scale so the box is filled, then crop the overflow around the center.
    let scale = (width as f32 / iw as f32).max(height as f32 / ih as f32);
    let (sw, sh) = (((iw as f32 * scale).ceil() as u32).max(width), ((ih as f32 * scale).ceil() as u32).max(height));
    let scaled = image::imageops::resize(&image, sw, sh, FilterType::Lanczos3);
    let cropped = image::imageops::crop_imm(&scaled, (sw - width) / 2, (sh - height) / 2, width, height).to_image();

    let mut data = cropped.into_raw();
    for pixel in data.as_chunks_mut::<4>().0 {
        let alpha = u16::from(pixel[3]);
        for channel in &mut pixel[..3] {
            *channel = ((u16::from(*channel) * alpha + 127) / 255) as u8;
        }
    }

    Pixmap::from_vec(data, IntSize::from_wh(width, height)?)
}

fn draw_image(canvas: &mut Pixmap, rect: (f32, f32, f32, f32), radius: f32, data: &[u8]) -> Result<(), SceneError> {
    let (x, y, w, h) = rect;
    let (pw, ph) = ((w.round() as u32).clamp(1, MAX_SIDE), (h.round() as u32).clamp(1, MAX_SIDE));

    let Some(picture) = decode(data, pw, ph) else {
        return Ok(());
    };

    let mask_path = rounded_rect(0.0, 0.0, pw as f32, ph as f32, radius).map_err(render_error)?;
    let mut mask = tiny_skia::Mask::new(pw, ph).ok_or_else(|| SceneError::Render("mask".into()))?;
    mask.fill_path(&mask_path, tiny_skia::FillRule::Winding, true, Transform::identity());

    let mut clipped = Pixmap::new(pw, ph).ok_or_else(|| SceneError::Render("layer".into()))?;
    clipped.draw_pixmap(0, 0, picture.as_ref(), &PixmapPaint::default(), Transform::identity(), Some(&mask));
    canvas.draw_pixmap(x.round() as i32, y.round() as i32, clipped.as_ref(), &PixmapPaint::default(), Transform::identity(), None);

    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn spec(layers: Vec<Layer>) -> SceneSpec {
        SceneSpec { width: 100, height: 60, background: [10, 20, 30, 255], layers }
    }

    fn pixel(png: &[u8], x: u32, y: u32) -> [u8; 4] {
        image::load_from_memory(png).unwrap().to_rgba8().get_pixel(x, y).0
    }

    #[test]
    fn render_should_paint_background_and_rect() {
        let png = render(&spec(vec![Layer::Rect { x: 10.0, y: 10.0, w: 20.0, h: 20.0, radius: 0.0, color: [255, 0, 0, 255] }])).unwrap();

        assert_eq!(pixel(&png, 0, 0), [10, 20, 30, 255]);
        assert_eq!(pixel(&png, 20, 20), [255, 0, 0, 255]);
    }

    #[test]
    fn render_should_center_text_on_its_anchor() {
        let layer = |align| Layer::Text { text: "Hi".into(), x: 50.0, y: 40.0, size: 24.0, color: [255, 255, 255, 255], align, max_width: None };
        let lit = |png: &[u8]| (0..100).filter(|x| (0..60).any(|y| pixel(png, *x, y) != [10, 20, 30, 255])).collect::<Vec<_>>();
        let left = lit(&render(&spec(vec![layer(Align::Left)])).unwrap());
        let right = lit(&render(&spec(vec![layer(Align::Right)])).unwrap());

        assert!(*left.first().unwrap() >= 49);
        assert!(*right.last().unwrap() <= 51);
    }

    #[test]
    fn render_should_skip_an_unreadable_image() {
        let layer = Layer::Image { x: 0.0, y: 0.0, w: 20.0, h: 20.0, radius: 0.0, data: vec![1, 2, 3] };

        assert_eq!(pixel(&render(&spec(vec![layer])).unwrap(), 5, 5), [10, 20, 30, 255]);
    }

    #[test]
    fn render_should_draw_a_circular_image() {
        let mut encoded = Cursor::new(Vec::new());
        image::RgbaImage::from_pixel(8, 8, image::Rgba([0, 255, 0, 255])).write_to(&mut encoded, image::ImageFormat::Png).unwrap();
        let layer = Layer::Image { x: 0.0, y: 0.0, w: 40.0, h: 40.0, radius: 20.0, data: encoded.into_inner() };
        let png = render(&spec(vec![layer])).unwrap();

        assert_eq!(pixel(&png, 20, 20), [0, 255, 0, 255]);
        assert_eq!(pixel(&png, 0, 0), [10, 20, 30, 255]);
    }

    #[test]
    fn render_should_reject_out_of_limits_specs() {
        let mut huge = spec(vec![]);
        huge.width = MAX_SIDE + 1;
        assert_eq!(render(&huge).unwrap_err(), SceneError::InvalidSize(MAX_SIDE + 1, 60));

        let layer = Layer::Rect { x: 0.0, y: 0.0, w: 1.0, h: 1.0, radius: 0.0, color: [0, 0, 0, 255] };
        assert!(matches!(render(&spec(vec![layer; MAX_LAYERS + 1])), Err(SceneError::TooManyLayers(_))));

        let nan = Layer::Rect { x: f32::NAN, y: 0.0, w: 1.0, h: 1.0, radius: 0.0, color: [0, 0, 0, 255] };
        assert!(matches!(render(&spec(vec![nan])), Err(SceneError::InvalidLayer(_))));
    }
}

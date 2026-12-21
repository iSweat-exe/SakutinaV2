//! Generic image scenes: a canvas plus an ordered list of layers (rectangles, text, images, GIFs).
//!
//! The caller (TypeScript) resolves every dynamic value before calling: this module only draws.
//! A scene with a GIF layer is rendered as an animated GIF, any other scene as a PNG.
//! Pure Rust, no Node-API: tested alone with `cargo test`.

use std::fmt;
use std::io::Cursor;

use ab_glyph::FontArc;
use image::codecs::gif::{GifDecoder, GifEncoder, Repeat};
use image::imageops::FilterType;
use image::{AnimationDecoder, Delay, Frame, ImageDecoder, ImageReader, Limits, RgbaImage};
use tiny_skia::{
    Color, FilterQuality, GradientStop, IntSize, LinearGradient, Paint, Pixmap, PixmapPaint, Point, SpreadMode,
    Transform,
};

use crate::draw::shapes::{fill_rounded, rounded_rect};
use crate::draw::text::{clean, custom_font, draw_text, fit_text, load_font, text_width};

/// Smallest and largest accepted canvas side, in pixels.
pub const MIN_SIDE: u32 = 16;
/// See [`MIN_SIDE`].
pub const MAX_SIDE: u32 = 2048;
/// Maximum number of layers in a scene.
pub const MAX_LAYERS: usize = 64;
/// Maximum size of one encoded image layer.
pub const MAX_IMAGE_BYTES: usize = 2 * 1024 * 1024;
/// Maximum size of one encoded GIF layer.
pub const MAX_GIF_BYTES: usize = 4 * 1024 * 1024;
/// Maximum number of characters of a text layer.
pub const MAX_TEXT_CHARS: usize = 500;
/// Largest canvas side of an animated scene.
pub const MAX_GIF_SIDE: u32 = 512;
/// Maximum number of frames of an animated output.
pub const MAX_GIF_FRAMES: usize = 60;
/// Maximum duration of an animated output, in milliseconds.
pub const MAX_GIF_MS: u32 = 5000;
/// Maximum size of an animated output.
pub const MAX_GIF_OUTPUT_BYTES: usize = 8 * 1024 * 1024;
const MAX_ALLOC_BYTES: u64 = 64 * 1024 * 1024;
/// Input frames kept per GIF layer, and the budget of decoded pixels across them.
const MAX_INPUT_FRAMES: usize = 120;
const MAX_INPUT_PIXELS: u64 = 48 * 1024 * 1024;
/// Shortest frame step of the output, and the delay browsers substitute for very short ones.
const MIN_STEP_MS: u32 = 40;
const SHORT_DELAY_MS: u32 = 100;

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

/// Second color of a two-stop linear gradient.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Gradient {
    /// RGBA color at the far end (the rectangle's own color is the start).
    pub to: [u8; 4],
    /// Top to bottom when true, left to right otherwise.
    pub vertical: bool,
}

/// One drawable element, painted in list order. `rotation` is in degrees, clockwise, around the layer's center.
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
        /// Optional gradient from `color` to another color.
        gradient: Option<Gradient>,
        /// Clockwise rotation in degrees.
        rotation: f32,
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
        /// Clockwise rotation in degrees.
        rotation: f32,
        /// Extra pixels between characters (negative tightens).
        letter_spacing: f32,
        /// Encoded TTF/OTF bytes; the bundled font is used when absent, too large or unreadable.
        font: Option<Vec<u8>>,
    },
    /// Encoded image (PNG, JPEG, WebP, first frame of a GIF) covering the box (center-cropped); unreadable images are skipped.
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
        /// Clockwise rotation in degrees.
        rotation: f32,
    },
    /// Animated GIF covering the box. Its presence makes the whole scene an animated GIF.
    Gif {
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
        /// Encoded GIF bytes.
        data: Vec<u8>,
        /// Clockwise rotation in degrees.
        rotation: f32,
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

impl SceneSpec {
    /// Whether rendering produces an animated GIF rather than a PNG.
    #[must_use]
    pub fn is_animated(&self) -> bool {
        self.layers.iter().any(|layer| matches!(layer, Layer::Gif { .. }))
    }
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
    /// The animated output breaks a limit (canvas side, unreadable GIF, output size).
    Animation(String),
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
            Self::Animation(reason) => write!(f, "Animated output refused: {reason}"),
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
            Layer::Rect { x, y, w, h, radius, rotation, .. }
            | Layer::Image { x, y, w, h, radius, rotation, .. }
            | Layer::Gif { x, y, w, h, radius, rotation, .. } => {
                finite(&[*x, *y, *w, *h, *radius, *rotation]) && *w > 0.0 && *h > 0.0 && *radius >= 0.0
            }
            Layer::Text { x, y, size, max_width, rotation, letter_spacing, .. } => {
                finite(&[*x, *y, *size, max_width.unwrap_or(0.0), *rotation, *letter_spacing])
                    && letter_spacing.abs() <= *size * 2.0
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

/// A decoded GIF, already scaled to its box: pictures and the time each one starts.
struct Track {
    frames: Vec<Pixmap>,
    starts: Vec<u32>,
    total_ms: u32,
}

impl Track {
    fn at(&self, time_ms: u32) -> &Pixmap {
        let t = time_ms % self.total_ms.max(1);
        let index = self.starts.partition_point(|start| *start <= t).saturating_sub(1);

        &self.frames[index]
    }
}

/// What an image-like layer draws: nothing (unreadable), one picture, or a GIF timeline.
enum Source {
    None,
    Still(Pixmap),
    Animated(Track),
}

/// Draws the scene: an animated GIF when it holds a GIF layer, a PNG otherwise.
///
/// # Errors
///
/// Fails when the spec is out of limits or the drawing/encoding fails. An unreadable image layer is skipped.
pub fn render(spec: &SceneSpec) -> Result<Vec<u8>, SceneError> {
    validate(spec)?;

    let default_font = load_font().map_err(render_error)?;
    let fonts: Vec<FontArc> = spec
        .layers
        .iter()
        .map(|layer| match layer {
            Layer::Text { font: Some(bytes), .. } => custom_font(bytes).unwrap_or_else(|| default_font.clone()),
            _ => default_font.clone(),
        })
        .collect();
    let sources = spec.layers.iter().map(resolve).collect::<Result<Vec<_>, _>>()?;

    if !spec.is_animated() {
        return draw(spec, &fonts, &sources, 0)?.encode_png().map_err(render_error);
    }

    render_gif(spec, &fonts, &sources)
}

fn render_gif(spec: &SceneSpec, fonts: &[FontArc], sources: &[Source]) -> Result<Vec<u8>, SceneError> {
    if spec.width > MAX_GIF_SIDE || spec.height > MAX_GIF_SIDE {
        return Err(SceneError::Animation(format!("canvas must be at most {MAX_GIF_SIDE} px per side")));
    }

    let (duration, step) = timeline(sources);
    let count = (duration.div_ceil(step) as usize).clamp(1, MAX_GIF_FRAMES);
    let mut output = Vec::new();

    {
        let mut encoder = GifEncoder::new_with_speed(&mut output, 10);
        encoder.set_repeat(Repeat::Infinite).map_err(render_error)?;

        for index in 0..count {
            let pixmap = draw(spec, fonts, sources, index as u32 * step)?;
            // tiny-skia stores premultiplied pixels and the canvas starts opaque only when the background is.
            let picture = RgbaImage::from_raw(spec.width, spec.height, unpremultiply(pixmap.data()))
                .ok_or_else(|| SceneError::Render("frame buffer".into()))?;
            let delay = Delay::from_numer_denom_ms(step, 1);

            encoder.encode_frame(Frame::from_parts(picture, 0, 0, delay)).map_err(render_error)?;
        }
    }

    if output.len() > MAX_GIF_OUTPUT_BYTES {
        return Err(SceneError::Animation(format!("result is {} bytes, the limit is {MAX_GIF_OUTPUT_BYTES}", output.len())));
    }

    Ok(output)
}

/// Total duration (capped) and frame step: the longest GIF sets the length, the 60-frame cap sets the step.
fn timeline(sources: &[Source]) -> (u32, u32) {
    let longest = sources
        .iter()
        .filter_map(|source| if let Source::Animated(track) = source { Some(track.total_ms) } else { None })
        .max()
        .unwrap_or(SHORT_DELAY_MS);
    let duration = longest.min(MAX_GIF_MS);
    let step = (duration.div_ceil(MAX_GIF_FRAMES as u32).div_ceil(10) * 10).max(MIN_STEP_MS);

    (duration, step)
}

fn unpremultiply(data: &[u8]) -> Vec<u8> {
    let mut out = data.to_vec();

    for pixel in out.as_chunks_mut::<4>().0 {
        let alpha = u16::from(pixel[3]);

        if alpha != 0 && alpha != 255 {
            for channel in &mut pixel[..3] {
                *channel = ((u16::from(*channel) * 255 + alpha / 2) / alpha).min(255) as u8;
            }
        }
    }

    out
}

fn draw(spec: &SceneSpec, fonts: &[FontArc], sources: &[Source], time_ms: u32) -> Result<Pixmap, SceneError> {
    let mut pixmap = Pixmap::new(spec.width, spec.height)
        .ok_or_else(|| SceneError::Render("could not allocate the canvas".into()))?;
    let [r, g, b, a] = spec.background;

    pixmap.fill(Color::from_rgba8(r, g, b, a));

    for ((layer, source), font) in spec.layers.iter().zip(sources).zip(fonts) {
        match layer {
            Layer::Rect { x, y, w, h, radius, color, gradient, rotation } => {
                rotated(&mut pixmap, *rotation, (x + w / 2.0, y + h / 2.0), |canvas| {
                    fill_rect(canvas, (*x, *y, *w, *h), *radius, *color, *gradient)
                })?;
            }
            Layer::Text { text, x, y, size, color, align, max_width, rotation, letter_spacing, .. } => {
                let mut line = clean(text);

                if let Some(max) = max_width {
                    line = fit_text(font, *size, *letter_spacing, &line, *max);
                }

                let width = text_width(font, *size, *letter_spacing, &line);
                let left = match align {
                    Align::Left => *x,
                    Align::Center => x - width / 2.0,
                    Align::Right => x - width,
                };

                rotated(&mut pixmap, *rotation, (left + width / 2.0, y - size * 0.3), |canvas| {
                    draw_text(canvas, font, &line, (left, *y), *size, *letter_spacing, *color);
                    Ok(())
                })?;
            }
            Layer::Image { x, y, w, h, radius, rotation, .. } | Layer::Gif { x, y, w, h, radius, rotation, .. } => {
                let picture = match source {
                    Source::None => continue,
                    Source::Still(picture) => picture,
                    Source::Animated(track) => track.at(time_ms),
                };

                rotated(&mut pixmap, *rotation, (x + w / 2.0, y + h / 2.0), |canvas| {
                    draw_picture(canvas, (*x, *y), *radius, picture)
                })?;
            }
        }
    }

    Ok(pixmap)
}

/// Runs `paint` on the canvas, or on a transparent copy that is then rotated around `center` and composited.
/// Content that starts outside the canvas is clipped before the rotation.
fn rotated(
    canvas: &mut Pixmap,
    degrees: f32,
    center: (f32, f32),
    paint: impl FnOnce(&mut Pixmap) -> Result<(), SceneError>,
) -> Result<(), SceneError> {
    if degrees.rem_euclid(360.0).abs() < 0.01 {
        return paint(canvas);
    }

    let mut layer = Pixmap::new(canvas.width(), canvas.height())
        .ok_or_else(|| SceneError::Render("could not allocate a layer".into()))?;

    paint(&mut layer)?;

    let options = PixmapPaint { quality: FilterQuality::Bilinear, ..PixmapPaint::default() };
    canvas.draw_pixmap(0, 0, layer.as_ref(), &options, Transform::from_rotate_at(degrees, center.0, center.1), None);

    Ok(())
}

fn fill_rect(
    canvas: &mut Pixmap,
    rect: (f32, f32, f32, f32),
    radius: f32,
    color: [u8; 4],
    gradient: Option<Gradient>,
) -> Result<(), SceneError> {
    let Some(gradient) = gradient else {
        return fill_rounded(canvas, rect, radius, color).map_err(render_error);
    };

    let (x, y, w, h) = rect;
    let (start, end) = if gradient.vertical { (Point::from_xy(x, y), Point::from_xy(x, y + h)) } else { (Point::from_xy(x, y), Point::from_xy(x + w, y)) };
    let stop = |position: f32, [r, g, b, a]: [u8; 4]| GradientStop::new(position, Color::from_rgba8(r, g, b, a));
    let shader = LinearGradient::new(start, end, vec![stop(0.0, color), stop(1.0, gradient.to)], SpreadMode::Pad, Transform::identity())
        .ok_or_else(|| SceneError::Render("invalid gradient".into()))?;
    let path = rounded_rect(x, y, w, h, radius).map_err(render_error)?;
    let paint = Paint { shader, anti_alias: true, ..Paint::default() };

    canvas.fill_path(&path, &paint, tiny_skia::FillRule::Winding, Transform::identity(), None);

    Ok(())
}

fn box_size(layer: &Layer) -> Option<(u32, u32)> {
    match layer {
        Layer::Image { w, h, .. } | Layer::Gif { w, h, .. } => {
            Some(((w.round() as u32).clamp(1, MAX_SIDE), (h.round() as u32).clamp(1, MAX_SIDE)))
        }
        _ => None,
    }
}

fn resolve(layer: &Layer) -> Result<Source, SceneError> {
    let Some((width, height)) = box_size(layer) else {
        return Ok(Source::None);
    };

    Ok(match layer {
        Layer::Image { data, .. } => decode(data, width, height).map_or(Source::None, Source::Still),
        Layer::Gif { data, .. } => decode_gif(data, width, height).map_or(Source::None, Source::Animated),
        _ => Source::None,
    })
}

/// Scales so the box is filled, crops the overflow around the center, and premultiplies for tiny-skia.
fn cover(image: &RgbaImage, width: u32, height: u32) -> Option<Pixmap> {
    let (iw, ih) = image.dimensions();
    let scale = (width as f32 / iw as f32).max(height as f32 / ih as f32);
    let (sw, sh) = (((iw as f32 * scale).ceil() as u32).max(width), ((ih as f32 * scale).ceil() as u32).max(height));
    let scaled = image::imageops::resize(image, sw, sh, FilterType::Lanczos3);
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

    cover(&reader.decode().ok()?.to_rgba8(), width, height)
}

fn decode_gif(bytes: &[u8], width: u32, height: u32) -> Option<Track> {
    if bytes.is_empty() || bytes.len() > MAX_GIF_BYTES {
        return None;
    }

    let decoder = GifDecoder::new(Cursor::new(bytes)).ok()?;
    let (iw, ih) = decoder.dimensions();

    if iw == 0 || ih == 0 || iw > MAX_SIDE * 2 || ih > MAX_SIDE * 2 {
        return None;
    }

    let by_pixels = (MAX_INPUT_PIXELS / (u64::from(iw) * u64::from(ih))).max(1) as usize;
    let keep = MAX_INPUT_FRAMES.min(by_pixels);
    let mut frames = Vec::new();
    let mut starts = Vec::new();
    let mut elapsed = 0_u32;

    for frame in decoder.into_frames().take(keep) {
        let frame = frame.ok()?;
        let (numer, denom) = frame.delay().numer_denom_ms();
        let delay = numer.checked_div(denom).unwrap_or(0);

        starts.push(elapsed);
        elapsed = elapsed.saturating_add(if delay < 20 { SHORT_DELAY_MS } else { delay });
        frames.push(cover(frame.buffer(), width, height)?);
    }

    if frames.is_empty() {
        return None;
    }

    Some(Track { frames, starts, total_ms: elapsed })
}

fn draw_picture(canvas: &mut Pixmap, origin: (f32, f32), radius: f32, picture: &Pixmap) -> Result<(), SceneError> {
    let (pw, ph) = (picture.width(), picture.height());
    let mask_path = rounded_rect(0.0, 0.0, pw as f32, ph as f32, radius).map_err(render_error)?;
    let mut mask = tiny_skia::Mask::new(pw, ph).ok_or_else(|| SceneError::Render("mask".into()))?;
    mask.fill_path(&mask_path, tiny_skia::FillRule::Winding, true, Transform::identity());

    let mut clipped = Pixmap::new(pw, ph).ok_or_else(|| SceneError::Render("layer".into()))?;
    clipped.draw_pixmap(0, 0, picture.as_ref(), &PixmapPaint::default(), Transform::identity(), Some(&mask));
    canvas.draw_pixmap(origin.0.round() as i32, origin.1.round() as i32, clipped.as_ref(), &PixmapPaint::default(), Transform::identity(), None);

    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn spec(layers: Vec<Layer>) -> SceneSpec {
        SceneSpec { width: 100, height: 60, background: [10, 20, 30, 255], layers }
    }

    fn rect(x: f32, y: f32, w: f32, h: f32, color: [u8; 4]) -> Layer {
        Layer::Rect { x, y, w, h, radius: 0.0, color, gradient: None, rotation: 0.0 }
    }

    fn image_layer(w: f32, h: f32, radius: f32, data: Vec<u8>) -> Layer {
        Layer::Image { x: 0.0, y: 0.0, w, h, radius, data, rotation: 0.0 }
    }

    fn pixel(png: &[u8], x: u32, y: u32) -> [u8; 4] {
        image::load_from_memory(png).unwrap().to_rgba8().get_pixel(x, y).0
    }

    fn solid_png(color: [u8; 4]) -> Vec<u8> {
        let mut encoded = Cursor::new(Vec::new());
        RgbaImage::from_pixel(8, 8, image::Rgba(color)).write_to(&mut encoded, image::ImageFormat::Png).unwrap();
        encoded.into_inner()
    }

    /// A GIF whose frames are solid colors, each shown for `delay_ms`.
    fn solid_gif(colors: &[[u8; 4]], delay_ms: u32) -> Vec<u8> {
        let mut output = Vec::new();
        {
            let mut encoder = GifEncoder::new(&mut output);
            encoder.set_repeat(Repeat::Infinite).unwrap();
            for color in colors {
                let picture = RgbaImage::from_pixel(8, 8, image::Rgba(*color));
                encoder.encode_frame(Frame::from_parts(picture, 0, 0, Delay::from_numer_denom_ms(delay_ms, 1))).unwrap();
            }
        }
        output
    }

    fn gif_frames(bytes: &[u8]) -> Vec<(RgbaImage, u32)> {
        GifDecoder::new(Cursor::new(bytes))
            .unwrap()
            .into_frames()
            .map(|frame| {
                let frame = frame.unwrap();
                let (n, d) = frame.delay().numer_denom_ms();
                (frame.into_buffer(), n / d)
            })
            .collect()
    }

    #[test]
    fn render_should_paint_background_and_rect() {
        let png = render(&spec(vec![rect(10.0, 10.0, 20.0, 20.0, [255, 0, 0, 255])])).unwrap();

        assert_eq!(pixel(&png, 0, 0), [10, 20, 30, 255]);
        assert_eq!(pixel(&png, 20, 20), [255, 0, 0, 255]);
    }

    #[test]
    fn render_should_center_text_on_its_anchor() {
        let layer = |align| Layer::Text { text: "Hi".into(), x: 50.0, y: 40.0, size: 24.0, color: [255, 255, 255, 255], align, max_width: None, rotation: 0.0, letter_spacing: 0.0, font: None };
        let lit = |png: &[u8]| (0..100).filter(|x| (0..60).any(|y| pixel(png, *x, y) != [10, 20, 30, 255])).collect::<Vec<_>>();
        let left = lit(&render(&spec(vec![layer(Align::Left)])).unwrap());
        let right = lit(&render(&spec(vec![layer(Align::Right)])).unwrap());

        assert!(*left.first().unwrap() >= 49);
        assert!(*right.last().unwrap() <= 51);
    }

    fn text_layer(font: Option<Vec<u8>>) -> Layer {
        Layer::Text { text: "Hello".into(), x: 5.0, y: 40.0, size: 24.0, color: [255, 255, 255, 255], align: Align::Left, max_width: None, rotation: 0.0, letter_spacing: 0.0, font }
    }

    #[test]
    fn render_should_fall_back_to_the_bundled_font_when_the_custom_one_is_unusable() {
        let plain = render(&spec(vec![text_layer(None)])).unwrap();

        assert_eq!(render(&spec(vec![text_layer(Some(vec![1, 2, 3]))])).unwrap(), plain);
        assert_eq!(render(&spec(vec![text_layer(Some(vec![0; crate::draw::text::MAX_FONT_BYTES + 1]))])).unwrap(), plain);
    }

    #[test]
    fn render_should_draw_with_a_custom_font() {
        let bytes = std::fs::read(concat!(env!("CARGO_MANIFEST_DIR"), "/tests/fixtures/Silkscreen-Regular.ttf")).unwrap();
        let plain = render(&spec(vec![text_layer(None)])).unwrap();
        let custom = render(&spec(vec![text_layer(Some(bytes))])).unwrap();

        assert_ne!(custom, plain);
    }

    #[test]
    fn render_should_skip_an_unreadable_image() {
        let png = render(&spec(vec![image_layer(20.0, 20.0, 0.0, vec![1, 2, 3])])).unwrap();

        assert_eq!(pixel(&png, 5, 5), [10, 20, 30, 255]);
    }

    #[test]
    fn render_should_draw_a_circular_image() {
        let png = render(&spec(vec![image_layer(40.0, 40.0, 20.0, solid_png([0, 255, 0, 255]))])).unwrap();

        assert_eq!(pixel(&png, 20, 20), [0, 255, 0, 255]);
        assert_eq!(pixel(&png, 0, 0), [10, 20, 30, 255]);
    }

    #[test]
    fn render_should_fade_a_gradient_from_one_color_to_the_other() {
        let layer = Layer::Rect {
            x: 0.0,
            y: 0.0,
            w: 100.0,
            h: 60.0,
            radius: 0.0,
            color: [255, 0, 0, 255],
            gradient: Some(Gradient { to: [0, 0, 255, 255], vertical: false }),
            rotation: 0.0,
        };
        let png = render(&spec(vec![layer])).unwrap();

        assert!(pixel(&png, 2, 30)[0] > 220);
        assert!(pixel(&png, 97, 30)[2] > 220);
    }

    #[test]
    fn render_should_rotate_a_layer_around_its_center() {
        let bar = |rotation| Layer::Rect { x: 10.0, y: 28.0, w: 80.0, h: 4.0, radius: 0.0, color: [255, 0, 0, 255], gradient: None, rotation };
        let flat = render(&spec(vec![bar(0.0)])).unwrap();
        let upright = render(&spec(vec![bar(90.0)])).unwrap();

        assert_eq!(pixel(&flat, 12, 30), [255, 0, 0, 255]);
        assert_eq!(pixel(&upright, 12, 30), [10, 20, 30, 255]);
        assert_eq!(pixel(&upright, 50, 30), [255, 0, 0, 255]);
    }

    #[test]
    fn render_should_reject_out_of_limits_specs() {
        let mut huge = spec(vec![]);
        huge.width = MAX_SIDE + 1;
        assert_eq!(render(&huge).unwrap_err(), SceneError::InvalidSize(MAX_SIDE + 1, 60));

        let layer = rect(0.0, 0.0, 1.0, 1.0, [0, 0, 0, 255]);
        assert!(matches!(render(&spec(vec![layer; MAX_LAYERS + 1])), Err(SceneError::TooManyLayers(_))));

        assert!(matches!(render(&spec(vec![rect(f32::NAN, 0.0, 1.0, 1.0, [0, 0, 0, 255])])), Err(SceneError::InvalidLayer(_))));
    }

    #[test]
    fn render_should_animate_a_scene_with_a_gif_layer() {
        let gif = Layer::Gif { x: 0.0, y: 0.0, w: 50.0, h: 60.0, radius: 0.0, data: solid_gif(&[[255, 0, 0, 255], [0, 0, 255, 255]], 200), rotation: 0.0 };
        let output = render(&spec(vec![rect(50.0, 0.0, 50.0, 60.0, [0, 255, 0, 255]), gif])).unwrap();
        let frames = gif_frames(&output);

        assert_eq!(&output[..3], b"GIF");
        assert!(frames.len() > 2);
        // Static layers stay on every frame while the GIF layer changes.
        assert!(frames.iter().all(|(picture, _)| picture.get_pixel(75, 30).0[1] > 200));
        let first = frames.first().unwrap().0.get_pixel(10, 30).0;
        let last = frames.last().unwrap().0.get_pixel(10, 30).0;
        assert!(first[0] > 200 && last[2] > 200);
    }

    #[test]
    fn render_should_cap_the_frame_count_and_the_duration() {
        let colors = vec![[255, 0, 0, 255]; 100];
        let gif = Layer::Gif { x: 0.0, y: 0.0, w: 40.0, h: 40.0, radius: 0.0, data: solid_gif(&colors, 100), rotation: 0.0 };
        let frames = gif_frames(&render(&spec(vec![gif])).unwrap());
        let total: u32 = frames.iter().map(|(_, delay)| delay).sum();

        assert!(frames.len() <= MAX_GIF_FRAMES);
        assert!(total <= MAX_GIF_MS + 100, "duration {total} ms");
    }

    #[test]
    fn render_should_refuse_an_animation_on_a_large_canvas() {
        let gif = Layer::Gif { x: 0.0, y: 0.0, w: 40.0, h: 40.0, radius: 0.0, data: solid_gif(&[[1, 2, 3, 255]], 100), rotation: 0.0 };
        let mut large = spec(vec![gif]);
        large.width = MAX_GIF_SIDE + 1;

        assert!(matches!(render(&large), Err(SceneError::Animation(_))));
    }

    #[test]
    fn render_should_skip_an_unreadable_gif_and_stay_a_png_sized_canvas() {
        let gif = Layer::Gif { x: 0.0, y: 0.0, w: 40.0, h: 40.0, radius: 0.0, data: vec![9, 9, 9], rotation: 0.0 };
        let output = render(&spec(vec![gif])).unwrap();

        assert_eq!(&output[..3], b"GIF");
    }
}

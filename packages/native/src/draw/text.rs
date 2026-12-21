//! Text: the bundled font, optional custom fonts, measuring, truncation and drawing.

use std::collections::HashMap;
use std::collections::hash_map::DefaultHasher;
use std::hash::{Hash, Hasher};
use std::sync::{Mutex, OnceLock};

use ab_glyph::{Font, FontArc, PxScale, ScaleFont};
use tiny_skia::Pixmap;

use super::DrawError;

const FONT_BYTES: &[u8] = include_bytes!("../../assets/Geist-Regular.ttf");

/// Largest accepted custom font file.
pub const MAX_FONT_BYTES: usize = 2 * 1024 * 1024;
/// Parsed custom fonts kept between renders; the cache is emptied when it is full.
const FONT_CACHE_SIZE: usize = 32;

/// Loads the bundled font.
pub(crate) fn load_font() -> Result<FontArc, DrawError> {
    FontArc::try_from_slice(FONT_BYTES).map_err(|e| DrawError(e.to_string()))
}

fn font_cache() -> &'static Mutex<HashMap<u64, FontArc>> {
    static CACHE: OnceLock<Mutex<HashMap<u64, FontArc>>> = OnceLock::new();

    CACHE.get_or_init(|| Mutex::new(HashMap::new()))
}

/// Parses a custom font, memoized by content. `None` when the bytes are too large or not a usable font:
/// callers then draw with the bundled font so a bad download never breaks an image.
pub(crate) fn custom_font(bytes: &[u8]) -> Option<FontArc> {
    if bytes.is_empty() || bytes.len() > MAX_FONT_BYTES {
        return None;
    }

    let mut hasher = DefaultHasher::new();
    bytes.hash(&mut hasher);
    let key = hasher.finish();

    if let Some(font) = font_cache().lock().ok()?.get(&key) {
        return Some(font.clone());
    }

    let font = FontArc::try_from_vec(bytes.to_vec()).ok()?;
    let mut cache = font_cache().lock().ok()?;

    if cache.len() >= FONT_CACHE_SIZE {
        cache.clear();
    }

    cache.insert(key, font.clone());

    Some(font)
}

/// Replaces control characters with spaces.
pub(crate) fn clean(text: &str) -> String {
    text.chars()
        .map(|c| if c.is_control() { ' ' } else { c })
        .collect()
}

/// Width of the text in pixels; a glyph missing from the font counts as a space. `spacing` is extra pixels between characters (none after the last).
pub(crate) fn text_width(font: &FontArc, size: f32, spacing: f32, text: &str) -> f32 {
    let scaled = font.as_scaled(PxScale::from(size));
    let space = scaled.h_advance(font.glyph_id(' '));
    let mut width = 0.0;
    let mut previous = None;
    let mut count = 0usize;

    for character in text.chars() {
        let id = font.glyph_id(character);
        count += 1;

        if id.0 == 0 {
            width += space;
            previous = None;
            continue;
        }

        if let Some(before) = previous {
            width += scaled.kern(before, id);
        }

        width += scaled.h_advance(id);
        previous = Some(id);
    }

    (width + spacing * count.saturating_sub(1) as f32).max(0.0)
}

/// Truncates with "..." to fit `max_width`.
pub(crate) fn fit_text(font: &FontArc, size: f32, spacing: f32, text: &str, max_width: f32) -> String {
    if text_width(font, size, spacing, text) <= max_width {
        return text.to_string();
    }

    let mut kept: Vec<char> = text.chars().collect();

    while !kept.is_empty() {
        kept.pop();
        let candidate = format!("{}...", kept.iter().collect::<String>().trim_end());

        if text_width(font, size, spacing, &candidate) <= max_width {
            return candidate;
        }
    }

    String::new()
}

/// Draws `text` from `x` on the given baseline.
pub(crate) fn draw_text(
    pixmap: &mut Pixmap,
    font: &FontArc,
    text: &str,
    position: (f32, f32),
    size: f32,
    spacing: f32,
    color: [u8; 4],
) {
    let (x, baseline) = position;
    let scale = PxScale::from(size);
    let scaled = font.as_scaled(scale);
    let space = scaled.h_advance(font.glyph_id(' '));
    let mut cursor = x;
    let mut previous = None;

    for character in text.chars() {
        let id = font.glyph_id(character);

        if id.0 == 0 {
            cursor += space + spacing;
            previous = None;
            continue;
        }

        if let Some(before) = previous {
            cursor += scaled.kern(before, id);
        }

        let glyph = id.with_scale_and_position(scale, ab_glyph::point(cursor, baseline));
        cursor += scaled.h_advance(id) + spacing;
        previous = Some(id);

        if let Some(outlined) = font.outline_glyph(glyph) {
            let bounds = outlined.px_bounds();
            outlined.draw(|gx, gy, coverage| {
                blend(
                    pixmap,
                    bounds.min.x as i32 + gx as i32,
                    bounds.min.y as i32 + gy as i32,
                    color,
                    coverage,
                );
            });
        }
    }
}

/// Blends one text pixel into the pixmap (premultiplied alpha).
fn blend(pixmap: &mut Pixmap, x: i32, y: i32, color: [u8; 4], coverage: f32) {
    let (width, height) = (pixmap.width() as i32, pixmap.height() as i32);

    if x < 0 || y < 0 || x >= width || y >= height {
        return;
    }

    let alpha = (coverage * f32::from(color[3]) / 255.0).clamp(0.0, 1.0);

    if alpha <= 0.0 {
        return;
    }

    let index = ((y * width + x) * 4) as usize;
    let data = pixmap.data_mut();
    let inverse = 1.0 - alpha;

    for channel in 0..3 {
        let blended = f32::from(color[channel]) * alpha + f32::from(data[index + channel]) * inverse;
        data[index + channel] = blended.round().min(255.0) as u8;
    }

    data[index + 3] = (255.0 * alpha + f32::from(data[index + 3]) * inverse)
        .round()
        .min(255.0) as u8;
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn fit_text_should_truncate_to_the_available_width() {
        let font = load_font().unwrap();
        let fitted = fit_text(&font, 44.0, 0.0, &"W".repeat(100), 300.0);

        assert!(fitted.ends_with("..."));
        assert!(text_width(&font, 44.0, 0.0, &fitted) <= 300.0);
        assert_eq!(fit_text(&font, 44.0, 0.0, "Ok", 300.0), "Ok");
    }

    #[test]
    fn text_width_should_count_missing_glyphs_as_spaces() {
        let font = load_font().unwrap();

        assert!(text_width(&font, 20.0, 0.0, "\u{1F600}") > 0.0);
        assert_eq!(
            text_width(&font, 20.0, 0.0, "\u{1F600}"),
            text_width(&font, 20.0, 0.0, " ")
        );
    }

    #[test]
    fn clean_should_replace_control_characters() {
        assert_eq!(clean("a\nb\u{0}c"), "a b c");
    }

    #[test]
    fn draw_text_should_leave_pixels_inside_the_canvas_only() {
        let font = load_font().unwrap();
        let mut pixmap = Pixmap::new(60, 30).unwrap();

        draw_text(&mut pixmap, &font, "Hi", (-20.0, 20.0), 24.0, 0.0, [255, 255, 255, 255]);
        draw_text(&mut pixmap, &font, "Hi", (50.0, 20.0), 24.0, 0.0, [255, 255, 255, 255]);

        assert!(pixmap.pixels().iter().any(|pixel| pixel.alpha() > 0));
    }

    #[test]
    fn custom_font_should_parse_valid_bytes_and_refuse_garbage_or_oversized_files() {
        assert!(custom_font(FONT_BYTES).is_some());
        assert!(custom_font(FONT_BYTES).is_some());
        assert!(custom_font(&[1, 2, 3, 4]).is_none());
        assert!(custom_font(&[]).is_none());
        assert!(custom_font(&vec![0; MAX_FONT_BYTES + 1]).is_none());
    }

    #[test]
    fn text_width_should_grow_by_the_spacing_between_characters_only() {
        let font = load_font().unwrap();
        let plain = text_width(&font, 20.0, 0.0, "abcd");

        assert!((text_width(&font, 20.0, 2.0, "abcd") - (plain + 6.0)).abs() < 0.001);
        assert_eq!(text_width(&font, 20.0, 5.0, "a"), text_width(&font, 20.0, 0.0, "a"));
        assert!(text_width(&font, 20.0, -50.0, "abcd") >= 0.0);
    }
}

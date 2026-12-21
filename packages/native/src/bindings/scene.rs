//! Node-API binding of the generic scene renderer.

use napi::bindgen_prelude::{AsyncTask, Buffer};
use napi::{Env, Error, Result, Task};
use napi_derive::napi;

use crate::scene::{self, Align, Gradient, Layer, SceneSpec};

/// One layer of a scene. `kind` is `rect`, `text`, `image` or `gif`; the other fields apply per kind.
#[napi(object)]
pub struct SceneLayer {
    /// `rect`, `text`, `image` or `gif`.
    pub kind: String,
    /// Left edge (anchor for text).
    pub x: f64,
    /// Top edge (baseline for text).
    pub y: f64,
    /// Width (rect, image).
    pub w: Option<f64>,
    /// Height (rect, image).
    pub h: Option<f64>,
    /// Corner radius (rect, image).
    pub radius: Option<f64>,
    /// `#RRGGBB` or `#RRGGBBAA` (rect, text).
    pub color: Option<String>,
    /// Text content.
    pub text: Option<String>,
    /// Font size (text).
    pub size: Option<f64>,
    /// `left`, `center` or `right` (text).
    pub align: Option<String>,
    /// Truncation width (text).
    pub max_width: Option<f64>,
    /// Extra pixels between characters, negative to tighten (text).
    pub letter_spacing: Option<f64>,
    /// Encoded image bytes (image, gif).
    pub data: Option<Buffer>,
    /// Clockwise rotation in degrees around the layer's center (any kind).
    pub rotation: Option<f64>,
    /// Gradient end color `#RRGGBB` or `#RRGGBBAA` (rect); `color` is the start.
    pub color2: Option<String>,
    /// `horizontal` (default) or `vertical` (rect with `color2`).
    pub gradient: Option<String>,
    /// Encoded TTF/OTF font bytes (text); the bundled font is used when absent or unusable.
    pub font: Option<Buffer>,
}

/// A whole scene.
#[napi(object)]
pub struct SceneInput {
    /// Canvas width.
    pub width: u32,
    /// Canvas height.
    pub height: u32,
    /// `#RRGGBB` or `#RRGGBBAA`.
    pub background: String,
    /// Layers, bottom first.
    pub layers: Vec<SceneLayer>,
}

/// Task run on the libuv thread pool.
pub struct RenderSceneTask {
    spec: SceneSpec,
}

impl Task for RenderSceneTask {
    type Output = Vec<u8>;
    type JsValue = Buffer;

    fn compute(&mut self) -> Result<Self::Output> {
        scene::render(&self.spec).map_err(|error| Error::from_reason(error.to_string()))
    }

    fn resolve(&mut self, _env: Env, output: Self::Output) -> Result<Self::JsValue> {
        Ok(output.into())
    }
}

fn color(value: &str) -> Result<[u8; 4]> {
    let invalid = || Error::from_reason(format!("Color must look like #RRGGBB or #RRGGBBAA, got \"{value}\"."));
    let digits = value.strip_prefix('#').ok_or_else(invalid)?;

    if !(digits.len() == 6 || digits.len() == 8) || !digits.chars().all(|c| c.is_ascii_hexdigit()) {
        return Err(invalid());
    }

    let channel = |i: usize| u8::from_str_radix(&digits[i..i + 2], 16).map_err(|_| invalid());

    Ok([channel(0)?, channel(2)?, channel(4)?, if digits.len() == 8 { channel(6)? } else { 255 }])
}

fn layer(input: SceneLayer) -> Result<Layer> {
    let missing = |name: &str| Error::from_reason(format!("Layer \"{}\" needs `{name}`.", input.kind));
    let (x, y) = (input.x as f32, input.y as f32);
    let rotation = input.rotation.unwrap_or(0.0) as f32;

    Ok(match input.kind.as_str() {
        "rect" => Layer::Rect {
            x,
            y,
            w: input.w.ok_or_else(|| missing("w"))? as f32,
            h: input.h.ok_or_else(|| missing("h"))? as f32,
            radius: input.radius.unwrap_or(0.0) as f32,
            color: color(input.color.as_deref().ok_or_else(|| missing("color"))?)?,
            gradient: match input.color2.as_deref() {
                None => None,
                Some(to) => Some(Gradient {
                    to: color(to)?,
                    vertical: match input.gradient.as_deref() {
                        None | Some("horizontal") => false,
                        Some("vertical") => true,
                        Some(other) => return Err(Error::from_reason(format!("Unknown gradient \"{other}\"."))),
                    },
                }),
            },
            rotation,
        },
        "text" => Layer::Text {
            text: input.text.clone().ok_or_else(|| missing("text"))?,
            x,
            y,
            size: input.size.ok_or_else(|| missing("size"))? as f32,
            color: color(input.color.as_deref().ok_or_else(|| missing("color"))?)?,
            align: match input.align.as_deref() {
                None | Some("left") => Align::Left,
                Some("center") => Align::Center,
                Some("right") => Align::Right,
                Some(other) => return Err(Error::from_reason(format!("Unknown align \"{other}\"."))),
            },
            max_width: input.max_width.map(|v| v as f32),
            rotation,
            letter_spacing: input.letter_spacing.unwrap_or(0.0) as f32,
            font: input.font.as_ref().map(|bytes| bytes.to_vec()),
        },
        "image" | "gif" => {
            let (w, h) = (input.w.ok_or_else(|| missing("w"))? as f32, input.h.ok_or_else(|| missing("h"))? as f32);
            let radius = input.radius.unwrap_or(0.0) as f32;
            let data = input.data.as_ref().ok_or_else(|| missing("data"))?.to_vec();

            if input.kind == "gif" {
                Layer::Gif { x, y, w, h, radius, data, rotation }
            } else {
                Layer::Image { x, y, w, h, radius, data, rotation }
            }
        }
        other => return Err(Error::from_reason(format!("Unknown layer kind \"{other}\"."))),
    })
}

/// Draws a scene off the JavaScript thread: a PNG, or an animated GIF when a layer has kind `gif`.
#[napi]
pub fn render_scene(input: SceneInput) -> Result<AsyncTask<RenderSceneTask>> {
    let spec = SceneSpec {
        width: input.width,
        height: input.height,
        background: color(&input.background)?,
        layers: input.layers.into_iter().map(layer).collect::<Result<Vec<_>>>()?,
    };

    Ok(AsyncTask::new(RenderSceneTask { spec }))
}

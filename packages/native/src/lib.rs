#![deny(missing_docs)]
//! CPU-heavy work of Sakutina exposed to Bun through Node-API.
//!
//! Business rules stay in TypeScript: this crate only does the heavy lifting (image rendering, and regex filters that must run in linear time).
//!
//! - `draw`: drawing primitives (shapes, text) shared by the renderers.
//! - `scene`: the scene renderer, pure Rust and testable alone.
//! - `pattern`: the regex filters of the auto-moderation.
//! - `bindings`: functions exposed to JavaScript, one per feature.

pub mod bindings;
pub(crate) mod draw;
pub mod pattern;
pub mod scene;

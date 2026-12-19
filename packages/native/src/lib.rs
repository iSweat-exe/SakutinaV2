#![deny(missing_docs)]
//! CPU-heavy work of Sakutina exposed to Bun through Node-API.
//!
//! Business rules stay in TypeScript: this crate only does the heavy lifting (today, image rendering) off the main thread.
//!
//! - `draw`: drawing primitives (shapes, text) shared by the renderers.
//! - `scene`: the scene renderer, pure Rust and testable alone.
//! - `bindings`: functions exposed to JavaScript, one per feature.

pub mod bindings;
pub(crate) mod draw;
pub mod scene;

//! Drawing primitives shared by the scene engine: rounded shapes and text.

use std::fmt;

pub(crate) mod shapes;
pub(crate) mod text;

/// Failure of a drawing primitive (an invalid path, an unreadable embedded font).
#[derive(Debug, PartialEq, Eq)]
pub struct DrawError(pub String);

impl fmt::Display for DrawError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(&self.0)
    }
}

impl std::error::Error for DrawError {}

//! JavaScript side of [`crate::pattern`].

use napi_derive::napi;

/// A compiled filter pattern.
#[napi]
pub struct Pattern {
    regex: regex::Regex,
}

#[napi]
impl Pattern {
    /// Compiles `pattern`; throws with the reason when it cannot be used.
    #[napi(factory)]
    pub fn compile(pattern: String) -> napi::Result<Self> {
        crate::pattern::compile(&pattern)
            .map(|regex| Self { regex })
            .map_err(napi::Error::from_reason)
    }

    /// Whether the pattern matches somewhere in `text`.
    #[napi]
    pub fn test(&self, text: String) -> bool {
        self.regex.is_match(&text)
    }
}

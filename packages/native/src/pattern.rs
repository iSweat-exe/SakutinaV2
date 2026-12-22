//! Server-written regex filters. The `regex` crate runs in time linear in the text, so no pattern can freeze the bot.

use regex::{Regex, RegexBuilder};

/// Longest accepted pattern, in characters.
pub const MAX_PATTERN_CHARS: usize = 500;
const SIZE_LIMIT: usize = 1 << 20;
const DFA_SIZE_LIMIT: usize = 1 << 20;
const NEST_LIMIT: u32 = 50;

/// Compiles a case-insensitive pattern within the size limits.
pub fn compile(pattern: &str) -> Result<Regex, String> {
    if pattern.chars().count() > MAX_PATTERN_CHARS {
        return Err(format!("pattern longer than {MAX_PATTERN_CHARS} characters"));
    }

    RegexBuilder::new(pattern)
        .case_insensitive(true)
        .size_limit(SIZE_LIMIT)
        .dfa_size_limit(DFA_SIZE_LIMIT)
        .nest_limit(NEST_LIMIT)
        .build()
        .map_err(|error| error.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn ignores_case() {
        assert!(compile(r"free\s*nitro").unwrap().is_match("FREE   Nitro here"));
    }

    #[test]
    fn refuses_what_it_cannot_run_in_linear_time() {
        assert!(compile(r"(.)\1{9,}").is_err());
        assert!(compile(r"(?=a)").is_err());
        assert!(compile("(").is_err());
    }

    #[test]
    fn refuses_oversized_patterns() {
        assert!(compile(&"a".repeat(MAX_PATTERN_CHARS + 1)).is_err());
        assert!(compile(r"(?:\w{100}){100}").is_err());
    }

    #[test]
    fn accepts_the_panel_templates() {
        for pattern in [
            r"(free|gratis)\s*(discord\s*)?nitro",
            r"(dlscord|discorcl|steamcommunlty|steancommunity)\.[a-z]{2,}",
            r"(grabify\.link|iplogger\.(org|com)|blasze\.tk)",
            r"\+\d{1,3}([\s.-]?\d){8,11}",
            r"[\w.+-]+@[\w-]+\.[a-z]{2,}",
        ] {
            assert!(compile(pattern).is_ok(), "{pattern}");
        }
    }
}

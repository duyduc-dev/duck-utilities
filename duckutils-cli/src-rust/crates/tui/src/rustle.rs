//! The mascot of the welcome box: the Duckutils duck, the same shape as the logo of the web app.
//!
//! It is the SVG path of `duckutils-fe/src/components/Logo` drawn in Unicode braille (2 x 4 dots to a
//! character), 12 characters wide and 4 rows high, in a neutral gray. `rustle_lines()` gives 5 `Line`s
//! (4 rows of duck and 1 blank spacing row), ready for a Paragraph.
//!
//! The names (`Rustle`, `RustlePose`) are kept from Claurst, whose crab this replaces, so the code that
//! animates the mascot did not need to change.

use ratatui::style::{Color, Modifier, Style};
use ratatui::text::Line;

/// The pose / expression the app asks for. The duck has one shape; only `Loading` changes how it looks.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum RustlePose {
    Default,
    ArmsUp,
    LookLeft,
    LookRight,
    LookDown,
    /// Loading / error spinner — `frame` drives the animation.
    Loading { frame: u64 },
}

/// The duck. Each row is 12 columns; a blank is a space.
const DUCK: [&str; 4] = [
    "     ⢸⣿⣿⣿⣶⣤ ",
    "⠠⣤⣤⣤⣴⣾⣿⣿⣿⣷  ",
    " ⠹⣿⣯⣉⣉⣻⣿⣿⡿  ",
    "  ⠈⠛⠛⠿⠿⠛⠋   ",
];

/// The gray of the duck: the same neutral as the accent color of the app.
const GRAY: Color = Color::Rgb(206, 206, 212);

/// While loading the duck breathes: it goes from the full gray to a darker one and back.
const BREATH: [Color; 6] = [
    Color::Rgb(206, 206, 212),
    Color::Rgb(176, 176, 182),
    Color::Rgb(146, 146, 152),
    Color::Rgb(116, 116, 122),
    Color::Rgb(146, 146, 152),
    Color::Rgb(176, 176, 182),
];

/// Returns 5 Lines: the 4 rows of the duck and a blank spacing line.
pub fn rustle_lines(pose: &RustlePose) -> [Line<'static>; 5] {
    let color = match pose {
        // one step every 5 frames (about 250 ms)
        RustlePose::Loading { frame } => BREATH[(*frame / 5) as usize % BREATH.len()],
        _ => GRAY,
    };
    let style = Style::default().fg(color).add_modifier(Modifier::BOLD);
    let row = |text: &str| Line::styled(text.to_string(), style);

    [row(DUCK[0]), row(DUCK[1]), row(DUCK[2]), row(DUCK[3]), Line::from("")]
}

#[cfg(test)]
mod tests {
    use unicode_width::UnicodeWidthStr;

    use super::*;

    fn line_text(line: &Line<'_>) -> String {
        line.spans.iter().map(|span| span.content.as_ref()).collect::<Vec<_>>().join("")
    }

    #[test]
    fn the_duck_is_four_rows_of_the_same_width_and_a_blank_line() {
        let lines = rustle_lines(&RustlePose::Default);
        for row in &lines[..4] {
            assert_eq!(UnicodeWidthStr::width(line_text(row).as_str()), 12, "{:?}", line_text(row));
        }
        assert_eq!(line_text(&lines[4]), "");
    }

    #[test]
    fn every_pose_is_the_same_neutral_duck_and_loading_changes_only_the_shade() {
        let default = rustle_lines(&RustlePose::Default);
        for pose in [RustlePose::ArmsUp, RustlePose::LookLeft, RustlePose::LookRight, RustlePose::LookDown] {
            assert_eq!(rustle_lines(&pose), default);
        }
        let dark = rustle_lines(&RustlePose::Loading { frame: 15 });
        assert_eq!(line_text(&dark[1]), line_text(&default[1]));
        assert_ne!(dark[1].style, default[1].style);
    }
}

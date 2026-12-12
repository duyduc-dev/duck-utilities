//! The look of the interactive screen: the header, the frame around the input, and the colours.

use std::io::{self, Write};

use crossterm::cursor::{MoveToColumn, MoveUp};
use crossterm::queue;
use crossterm::terminal::{self, Clear, ClearType};

pub(crate) const ACCENT: &str = "\x1b[38;5;220m";
pub(crate) const DIM: &str = "\x1b[38;5;245m";
pub(crate) const BOLD: &str = "\x1b[1m";
pub(crate) const RESET: &str = "\x1b[0m";

const FALLBACK_WIDTH: usize = 80;

fn width() -> usize {
    terminal::size().map_or(FALLBACK_WIDTH, |(columns, _)| usize::from(columns))
}

fn rule() -> String {
    // one column short, so that the terminal never wraps the line
    format!("{DIM}{}{RESET}", "─".repeat(width().saturating_sub(1)))
}

/// The header shown once, when the interactive screen starts.
pub(crate) fn banner(model: &str, permissions: &str, branch: &str, directory: &str) -> String {
    format!(
        "{ACCENT}╭─ 🦆 {BOLD}Duckutils{RESET}\n\
         {ACCENT}│{RESET}  {model} {DIM}· {permissions} · {branch}{RESET}\n\
         {ACCENT}│{RESET}  {DIM}{directory}{RESET}\n\
         {ACCENT}╰─{RESET} {DIM}/help commands · Tab for workflow completions · \
         Shift+Enter newline · Esc interrupts{RESET}"
    )
}

/// Draws the frame of the input, and leaves the cursor on the empty line inside it.
pub(crate) fn open_input(out: &mut impl Write, footer: &str) -> io::Result<()> {
    let shown: String = footer.chars().take(width().saturating_sub(3)).collect();
    write!(out, "\n{}\n\n{}\n  {DIM}{shown}{RESET}", rule(), rule())?;
    queue!(out, MoveUp(2), MoveToColumn(0))?;
    out.flush()
}

/// Closes the frame under the text that was entered, and drops the footer.
pub(crate) fn close_input(out: &mut impl Write) -> io::Result<()> {
    queue!(out, MoveToColumn(0), Clear(ClearType::FromCursorDown))?;
    writeln!(out, "{}", rule())?;
    out.flush()
}

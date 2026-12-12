//! Inline terminal interface. The Markdown renderer and slash parser are adapted
//! from Claurst; see README.md for source paths, revision, and modifications.
use std::io::{self, IsTerminal, Write};

use anyhow::Result;
use crossterm::{
    execute,
    style::{Attribute, Color as TermColor, Print, ResetColor, SetAttribute, SetForegroundColor},
};
use ratatui::style::{Color, Modifier};
use rustyline::{error::ReadlineError, DefaultEditor};

pub struct Ui {
    editor: Option<DefaultEditor>,
    styled: bool,
    pending: String,
}

impl Ui {
    pub fn new() -> Result<Self> {
        let interactive = io::stdin().is_terminal() && io::stdout().is_terminal();
        Ok(Self {
            editor: if interactive {
                Some(DefaultEditor::new()?)
            } else {
                None
            },
            styled: interactive
                && std::env::var_os("NO_COLOR").is_none()
                && std::env::var("TERM").as_deref() != Ok("dumb"),
            pending: String::new(),
        })
    }

    pub fn read_message(&mut self) -> Result<String> {
        if let Some(editor) = &mut self.editor {
            match editor.readline("You > ") {
                Ok(line) => {
                    let text = line.trim().to_owned();
                    if !text.is_empty() {
                        let _ = editor.add_history_entry(text.as_str());
                    }
                    Ok(text)
                }
                Err(ReadlineError::Eof | ReadlineError::Interrupted) => Ok("/quit".into()),
                Err(error) => Err(error.into()),
            }
        } else {
            super::input("\nYou > ")
        }
    }

    pub fn begin(&self) -> Result<()> {
        print!("\nDuckutils > ");
        io::stdout().flush()?;
        Ok(())
    }

    pub fn delta(&mut self, text: &str) -> Result<()> {
        // Model output is untrusted: never pass terminal control sequences through.
        let text = safe_text(text);
        if self.styled {
            self.pending.push_str(&text);
        } else {
            print!("{text}");
            io::stdout().flush()?;
        }
        Ok(())
    }

    pub fn flush(&mut self) -> Result<()> {
        if self.pending.is_empty() {
            return Ok(());
        }
        let width = crossterm::terminal::size().map(|(w, _)| w).unwrap_or(80);
        let lines = crate::messages::markdown::render_markdown(&self.pending, width);
        let mut out = io::stdout().lock();
        writeln!(out)?;
        for line in lines {
            for span in line.spans {
                if let Some(color) = span.style.fg {
                    execute!(out, SetForegroundColor(color_to_terminal(color)))?;
                }
                if span.style.add_modifier.contains(Modifier::BOLD) {
                    execute!(out, SetAttribute(Attribute::Bold))?;
                }
                if span.style.add_modifier.contains(Modifier::ITALIC) {
                    execute!(out, SetAttribute(Attribute::Italic))?;
                }
                if span.style.add_modifier.contains(Modifier::UNDERLINED) {
                    execute!(out, SetAttribute(Attribute::Underlined))?;
                }
                execute!(
                    out,
                    Print(span.content),
                    SetAttribute(Attribute::Reset),
                    ResetColor
                )?;
            }
            writeln!(out)?;
        }
        out.flush()?;
        self.pending.clear();
        Ok(())
    }
}

fn color_to_terminal(color: Color) -> TermColor {
    match color {
        Color::Black => TermColor::Black,
        Color::Red => TermColor::DarkRed,
        Color::Green => TermColor::DarkGreen,
        Color::Yellow => TermColor::Yellow,
        Color::Blue => TermColor::DarkBlue,
        Color::Magenta => TermColor::DarkMagenta,
        Color::Cyan => TermColor::Cyan,
        Color::Gray => TermColor::Grey,
        Color::DarkGray => TermColor::DarkGrey,
        Color::LightRed => TermColor::Red,
        Color::LightGreen => TermColor::Green,
        Color::LightYellow => TermColor::Yellow,
        Color::LightBlue => TermColor::Blue,
        Color::LightMagenta => TermColor::Magenta,
        Color::LightCyan => TermColor::Cyan,
        Color::White => TermColor::White,
        Color::Rgb(r, g, b) => TermColor::Rgb { r, g, b },
        Color::Indexed(n) => TermColor::AnsiValue(n),
        Color::Reset => TermColor::Reset,
    }
}

pub fn safe_text(text: &str) -> String {
    text.chars()
        .flat_map(|c| {
            if c.is_control() && c != '\n' && c != '\t' {
                c.escape_default().collect::<Vec<_>>()
            } else {
                vec![c]
            }
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn strips_terminal_controls_but_keeps_layout() {
        assert_eq!(
            safe_text("hello\u{1b}[2J\r\n\tworld"),
            "hello\\u{1b}[2J\\r\n\tworld"
        );
    }

    #[test]
    fn upstream_renderer_formats_headings_code_and_tables() {
        let lines = crate::messages::markdown::render_markdown(
            "# Heading\n\n```rust\nlet x = 1;\n```\n\n| name | value |\n| --- | --- |\n| x | 1 |",
            80,
        );
        let text = lines
            .iter()
            .map(|line| {
                line.spans
                    .iter()
                    .map(|s| s.content.as_ref())
                    .collect::<String>()
            })
            .collect::<Vec<_>>()
            .join("\n");
        assert!(text.contains("Heading"));
        assert!(text.contains("let x = 1;"));
        assert!(text.contains("name"));
        assert!(lines[0].spans[0]
            .style
            .add_modifier
            .contains(Modifier::BOLD));
    }
}

"""Tools package."""

# Import tool modules here so they register themselves in src/tools/registry.py.
from src.tools.pdf import translate_pdf  # noqa: F401
from src.tools.utility import calculator, current_time  # noqa: F401
from src.tools.web import fetch_url, view_page, web_search  # noqa: F401

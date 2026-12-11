export const TOOL_LABELS: Record<string, { running: string; done: string }> = {
  calculator: { running: "Calculating", done: "Calculated" },
  current_time: { running: "Checking the time", done: "Checked the time" },
  translate_pdf: { running: "Translating the PDF", done: "Translated the PDF" },
  web_search: { running: "Searching the web", done: "Searched the web" },
  fetch_url: { running: "Reading a page", done: "Read a page" },
  read_attachment: { running: "Reading the file", done: "Read the file" },
  create_artifact: { running: "Creating a document", done: "Created a document" },
  create_file: { running: "Creating a file", done: "Created a file" },
  generate_image: { running: "Drawing an image", done: "Drew an image" },
};

import {
  readdirSync,
  statSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
  existsSync,
  unlinkSync,
} from "fs";
import path from "path";

const sourceDir = path.resolve(process.cwd(), "src/components");

function toPascalCase(fileName) {
  return fileName
    .replace(/\.tsx$/, "")
    .split("-")
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join("");
}

const files = readdirSync(sourceDir).filter((file) =>
  statSync(path.join(sourceDir, file)).isFile(),
);

for (const file of files) {
  if (!file.endsWith(".tsx")) {
    continue;
  }

  const sourceFile = path.join(sourceDir, file);

  const folderName = toPascalCase(file);
  const targetFolder = path.join(sourceDir, folderName);
  const targetFile = path.join(targetFolder, "index.tsx");

  // Create folder if it doesn't exist
  if (!existsSync(targetFolder)) {
    mkdirSync(targetFolder, { recursive: true });
  }

  // Skip if already transformed
  if (existsSync(targetFile)) {
    console.log(`⏭ Skipped ${file} (${folderName}/index.tsx already exists)`);
    continue;
  }

  // Read original file
  const content = readFileSync(sourceFile, "utf8");

  // Write new index.tsx
  writeFileSync(targetFile, content, "utf8");

  // Delete original file
  unlinkSync(sourceFile);

  console.log(`✅ ${file} → ${folderName}/index.tsx`);
}

console.log("🎉 Done!");
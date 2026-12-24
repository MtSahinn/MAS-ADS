// Ayrı test veritabanıyla geliştirme sunucusu (port 3101). Asıl yerel veritabanına dokunmaz.
const { spawn } = require("node:child_process");
const path = require("node:path");
spawn(process.execPath, [path.join("node_modules", "next", "dist", "bin", "next"), "dev", "-p", "3101"], {
  cwd: path.join(__dirname, ".."), stdio: "inherit",
  env: { ...process.env, PGLITE_DIR: path.join(".data", "test-pg"), APP_URL: "http://localhost:3101" },
}).on("exit", (c) => process.exit(c ?? 0));

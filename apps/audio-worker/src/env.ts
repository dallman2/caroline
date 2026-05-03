import * as dotenv from 'dotenv';
import path from 'path';
import fs from 'fs';

function findEnvFile(startDir: string): string | null {
  const envName = '.env';
  let currentDir = startDir;
  while (currentDir !== path.parse(currentDir).root) {
    const envPath = path.join(currentDir, envName);
    if (fs.existsSync(envPath)) {
      return envPath;
    }
    currentDir = path.dirname(currentDir);
  }
  return null;
}

const envPath = findEnvFile(__dirname);
if (envPath) {
  dotenv.config({ path: envPath });
}

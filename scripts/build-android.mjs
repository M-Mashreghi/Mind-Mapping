// Builds the Android app: the web build, copied into the Capacitor project, then a release APK
// in release/Argument-Mapper-<version>.apk. Needs a JDK 21 and the Android SDK (ANDROID_HOME).
import { execSync } from 'node:child_process';
import { copyFileSync, mkdirSync, readFileSync } from 'node:fs';

const { version } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
const run = (cmd, cwd) => execSync(cmd, { stdio: 'inherit', cwd });

run('npm run build:web');
run('npx cap sync android');
run(process.platform === 'win32' ? 'gradlew.bat assembleRelease' : './gradlew assembleRelease', 'android');
mkdirSync('release', { recursive: true });
const out = `release/Argument-Mapper-${version}.apk`;
copyFileSync('android/app/build/outputs/apk/release/app-release.apk', out);
console.log(`Built ${out}`);

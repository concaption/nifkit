// Gitignore templates written for this tool. [key, group, label, patterns].
export const GITIGNORE: [string, "lang" | "framework" | "tool" | "os" | "editor", string, string][] = [
  ["node", "lang", "Node.js", `node_modules/
npm-debug.log*
yarn-debug.log*
yarn-error.log*
pnpm-debug.log*
.pnpm-store/
.npm/
.yarn/*
!.yarn/patches
!.yarn/plugins
!.yarn/releases
.eslintcache
.cache/
coverage/
*.tsbuildinfo
dist/
build/`],
  ["python", "lang", "Python", `__pycache__/
*.py[cod]
*.so
.Python
.venv/
venv/
env/
*.egg-info/
.eggs/
build/
dist/
.pytest_cache/
.mypy_cache/
.ruff_cache/
.tox/
.coverage
htmlcov/
.ipynb_checkpoints/`],
  ["go", "lang", "Go", `*.exe
*.exe~
*.dll
*.so
*.dylib
*.test
*.out
coverage.*
go.work
go.work.sum
bin/
vendor/`],
  ["rust", "lang", "Rust", `target/
**/*.rs.bk
*.pdb`],
  ["java", "lang", "Java / Kotlin", `*.class
*.jar
*.war
*.ear
hs_err_pid*
target/
.gradle/
build/
out/
!gradle/wrapper/gradle-wrapper.jar
.kotlin/`],
  ["dotnet", "lang", ".NET / C#", `bin/
obj/
*.user
*.suo
*.userprefs
.vs/
*.nupkg
packages/
TestResults/
*.rsuser`],
  ["php", "lang", "PHP / Composer", `vendor/
composer.phar
.phpunit.result.cache
.php-cs-fixer.cache`],
  ["ruby", "lang", "Ruby", `*.gem
.bundle/
vendor/bundle/
coverage/
.byebug_history
.rspec_status`],
  ["swift", "lang", "Swift / Xcode", `xcuserdata/
*.xcscmblueprint
*.xccheckout
DerivedData/
build/
*.ipa
*.dSYM.zip
*.dSYM
.build/
Packages/
Pods/
Carthage/Build/`],
  ["dart", "lang", "Dart / Flutter", `.dart_tool/
.packages
build/
.flutter-plugins
.flutter-plugins-dependencies
*.iml
.pub-cache/`],
  ["c", "lang", "C / C++", `*.o
*.obj
*.a
*.lib
*.so
*.dylib
*.dll
*.exe
*.out
build/
cmake-build-*/
CMakeFiles/
CMakeCache.txt
compile_commands.json`],
  ["nextjs", "framework", "Next.js", `.next/
out/
next-env.d.ts
.vercel/`],
  ["vite", "framework", "Vite / React / Vue", `dist/
dist-ssr/
*.local
.vite/`],
  ["nuxt", "framework", "Nuxt", `.nuxt/
.output/
.data/
.nitro/`],
  ["svelte", "framework", "SvelteKit", `.svelte-kit/
build/
.vercel/
.netlify/`],
  ["astro", "framework", "Astro", `dist/
.astro/`],
  ["django", "framework", "Django", `*.log
local_settings.py
db.sqlite3
db.sqlite3-journal
media/
staticfiles/`],
  ["rails", "framework", "Rails", `/log/*
/tmp/*
!/log/.keep
!/tmp/.keep
/storage/*
/public/assets
/public/packs
/config/master.key
/config/credentials/*.key`],
  ["laravel", "framework", "Laravel", `/vendor/
/node_modules/
/public/hot
/public/storage
/storage/*.key
.phpunit.result.cache
Homestead.json
Homestead.yaml`],
  ["android", "framework", "Android", `*.apk
*.aab
*.ap_
.gradle/
local.properties
captures/
.externalNativeBuild/
.cxx/
*.keystore
!debug.keystore`],
  ["unity", "framework", "Unity", `/[Ll]ibrary/
/[Tt]emp/
/[Oo]bj/
/[Bb]uild/
/[Bb]uilds/
/[Ll]ogs/
/[Uu]ser[Ss]ettings/
*.csproj
*.sln
*.pidb
*.apk
*.unitypackage`],
  ["env", "tool", "Secrets (.env)", `.env
.env.*
!.env.example
*.pem
*.key
secrets.json`],
  ["logs", "tool", "Logs and temp files", `logs/
*.log
tmp/
temp/
*.tmp
*.bak
*.swp`],
  ["terraform", "tool", "Terraform", `.terraform/
*.tfstate
*.tfstate.*
crash.log
crash.*.log
*.tfvars
*.tfvars.json
override.tf
override.tf.json
.terraformrc
terraform.rc`],
  ["docker", "tool", "Docker", `.docker/
docker-compose.override.yml`],
  ["jupyter", "tool", "Jupyter", `.ipynb_checkpoints/
*/.ipynb_checkpoints/*
profile_default/
ipython_config.py`],
  ["macos", "os", "macOS", `.DS_Store
.AppleDouble
.LSOverride
._*
.Spotlight-V100
.Trashes
.fseventsd`],
  ["windows", "os", "Windows", `Thumbs.db
Thumbs.db:encryptable
ehthumbs.db
Desktop.ini
$RECYCLE.BIN/
*.lnk`],
  ["linux", "os", "Linux", `*~
.fuse_hidden*
.directory
.Trash-*
.nfs*`],
  ["vscode", "editor", "VS Code", `.vscode/*
!.vscode/settings.json
!.vscode/tasks.json
!.vscode/launch.json
!.vscode/extensions.json
*.code-workspace
.history/`],
  ["jetbrains", "editor", "JetBrains IDEs", `.idea/
*.iml
*.ipr
*.iws
out/`],
  ["vim", "editor", "Vim", `[._]*.s[a-v][a-z]
[._]*.sw[a-p]
Session.vim
.netrwhist
tags`],
  ["emacs", "editor", "Emacs", `*~
\\#*\\#
.\\#*
.emacs.desktop
auto-save-list/`],
  ["sublime", "editor", "Sublime Text", `*.sublime-workspace
*.tmlanguage.cache
*.tmPreferences.cache`],
];

// Developer cheat sheets: content written for Nifkit (MIT, like the rest of the code). Facts about
// commands and keys are not copyrightable; the wording here is our own, not copied from devhints,
// QuickRef or cheat.sh. English only (commands are English anyway).
//
// Format per sheet: "## Section" starts a section; "code :: description" is one row. Blank lines ignored.
// `kind: "keys"` renders the code as key caps (editor shortcuts); "cmd" renders it as a copyable command.

export type SheetSrc = { id: string; name: string; kind: "keys" | "cmd"; blurb: string; body: string };

export const SHEETS: SheetSrc[] = [
  {
    id: "vim",
    name: "Vim",
    kind: "keys",
    blurb: "Modal editor: motions, edits, search, windows",
    body: `
## Modes
i :: Insert before the cursor
a :: Insert after the cursor
I :: Insert at the start of the line
A :: Append at the end of the line
o :: Open a new line below and insert
O :: Open a new line above and insert
v :: Visual mode (characters)
V :: Visual mode (whole lines)
Ctrl+v :: Visual block mode (columns)
Esc :: Back to normal mode
R :: Replace mode (overtype)

## Move
h j k l :: Left, down, up, right
w / b / e :: Next word start, previous word start, word end
W / B / E :: Same, but words split only on spaces
0 / ^ / $ :: Line start, first non-blank, line end
gg / G :: First line, last line
42G :: Go to line 42
} / { :: Next or previous paragraph
% :: Jump to the matching bracket
f x / F x :: Jump to the next or previous x on the line
t x / T x :: Jump to just before the next or previous x
; / , :: Repeat the last f/t forward or backward
Ctrl+d / Ctrl+u :: Half a page down or up
Ctrl+f / Ctrl+b :: A full page down or up
H / M / L :: Top, middle, bottom of the screen
zz :: Centre the current line on screen

## Edit
x :: Delete the character under the cursor
dd :: Delete (cut) the line
D :: Delete to the end of the line
dw :: Delete to the next word
cw :: Change to the end of the word
cc :: Change the whole line
ciw :: Change the word under the cursor
ci" :: Change inside quotes
da( :: Delete around parentheses, including them
yy :: Yank (copy) the line
yiw :: Yank the word under the cursor
p / P :: Paste after or before the cursor
u :: Undo
Ctrl+r :: Redo
. :: Repeat the last change
>> / << :: Indent or outdent the line
J :: Join the next line onto this one
~ :: Toggle the case of the character
r x :: Replace the character with x

## Search and replace
/text :: Search forward
?text :: Search backward
n / N :: Next or previous match
* / # :: Search the word under the cursor forward or backward
:s/old/new/ :: Replace the first match on the line
:s/old/new/g :: Replace every match on the line
:%s/old/new/g :: Replace in the whole file
:%s/old/new/gc :: Replace in the whole file, asking each time
:noh :: Clear search highlighting

## Files
:w :: Save
:q :: Quit
:wq or ZZ :: Save and quit
:q! or ZQ :: Quit without saving
:e file :: Open a file
:r file :: Insert a file below the cursor
:saveas file :: Save under a new name

## Windows, buffers and tabs
:sp / :vsp :: Split horizontally or vertically
Ctrl+w h/j/k/l :: Move to the split on that side
Ctrl+w w :: Cycle through splits
Ctrl+w q :: Close the split
:ls :: List open buffers
:bn / :bp :: Next or previous buffer
:tabnew :: Open a new tab
gt / gT :: Next or previous tab

## Macros and marks
qa :: Start recording a macro into register a
q :: Stop recording
@a :: Play macro a
@@ :: Play the last macro again
ma :: Set mark a
'a :: Jump to the line of mark a
\`\` :: Jump back to where you were
`,
  },
  {
    id: "tmux",
    name: "tmux",
    kind: "keys",
    blurb: "Terminal multiplexer: sessions, windows, panes (prefix Ctrl+b)",
    body: `
## Sessions (shell)
tmux :: Start a new session
tmux new -s work :: Start a session named work
tmux ls :: List sessions
tmux attach -t work :: Attach to the session named work
tmux kill-session -t work :: Kill the session named work

## Sessions (keys)
Ctrl+b d :: Detach from the session
Ctrl+b s :: Pick a session from a list
Ctrl+b $ :: Rename the session
Ctrl+b ( / ) :: Previous or next session

## Windows
Ctrl+b c :: Create a window
Ctrl+b , :: Rename the window
Ctrl+b n / p :: Next or previous window
Ctrl+b 0-9 :: Go to window by number
Ctrl+b w :: Pick a window from a list
Ctrl+b & :: Close the window
Ctrl+b l :: Toggle the last used window

## Panes
Ctrl+b % :: Split left and right
Ctrl+b " :: Split top and bottom
Ctrl+b arrow :: Move to the pane in that direction
Ctrl+b o :: Cycle through panes
Ctrl+b z :: Zoom the pane in or out
Ctrl+b x :: Close the pane
Ctrl+b ! :: Turn the pane into its own window
Ctrl+b { / } :: Swap the pane with the previous or next
Ctrl+b Space :: Cycle through layouts
Ctrl+b q :: Show pane numbers
Ctrl+b Ctrl+arrow :: Resize the pane

## Copy mode
Ctrl+b [ :: Enter copy mode (scroll back)
q :: Leave copy mode
Space :: Start a selection (vi keys)
Enter :: Copy the selection
Ctrl+b ] :: Paste the copied text

## Misc
Ctrl+b : :: Command prompt
Ctrl+b ? :: List every key binding
Ctrl+b t :: Show a clock
:setw synchronize-panes on :: Type into every pane at once
tmux source-file ~/.tmux.conf :: Reload the config
`,
  },
  {
    id: "git",
    name: "Git",
    kind: "cmd",
    blurb: "Version control: commit, branch, merge, rebase, undo",
    body: `
## Set up
git init :: Start a repository in this folder
git clone <url> :: Copy a remote repository
git config --global user.name "Name" :: Set your name for commits
git config --global user.email "you@example.com" :: Set your email for commits

## Everyday
git status :: Show changed and staged files
git add <file> :: Stage a file
git add -p :: Stage changes hunk by hunk
git commit -m "message" :: Commit staged changes
git commit --amend :: Edit the last commit (message or content)
git diff :: Unstaged changes
git diff --staged :: Staged changes
git log --oneline --graph --all :: Compact history of every branch

## Branches
git branch :: List local branches
git switch <branch> :: Change branch
git switch -c <branch> :: Create a branch and switch to it
git branch -d <branch> :: Delete a merged branch
git branch -D <branch> :: Force delete a branch
git merge <branch> :: Merge a branch into the current one
git rebase <branch> :: Replay your commits on top of a branch
git rebase -i HEAD~3 :: Edit, squash or reorder the last 3 commits
git cherry-pick <commit> :: Apply one commit onto this branch

## Remotes
git remote -v :: List remotes
git fetch :: Download new commits without merging
git pull --rebase :: Fetch and rebase your work on top
git push :: Upload commits
git push -u origin <branch> :: Push a new branch and track it
git push --force-with-lease :: Force push, but only if nobody else pushed

## Undo
git restore <file> :: Discard unstaged changes in a file
git restore --staged <file> :: Unstage a file, keep the changes
git reset --soft HEAD~1 :: Undo the last commit, keep changes staged
git reset --hard HEAD~1 :: Drop the last commit and its changes
git revert <commit> :: New commit that undoes an old one
git reflog :: Every place HEAD has been (recover lost commits)

## Stash
git stash :: Shelve uncommitted changes
git stash -u :: Shelve, including untracked files
git stash list :: List stashes
git stash pop :: Re-apply the latest stash and drop it

## Inspect
git show <commit> :: Show one commit
git blame <file> :: Who last changed each line
git log -p <file> :: History of one file with diffs
git log -S "text" :: Commits that added or removed text
git bisect start :: Binary search for the commit that broke something
`,
  },
  {
    id: "markdown",
    name: "Markdown",
    kind: "cmd",
    blurb: "Formatting syntax, including GitHub flavoured extras",
    body: `
## Text
**bold** :: Bold
*italic* :: Italic
~~struck~~ :: Strikethrough (GitHub)
\`code\` :: Inline code
> quote :: Block quote
--- :: Horizontal rule
line one\\ :: Line break (or end the line with two spaces)

## Headings
# Heading 1 :: Top level heading
## Heading 2 :: Second level
### Heading 3 :: Third level (up to six #)

## Lists
- item :: Bullet list (also * or +)
1. item :: Numbered list
  - nested :: Indent two or more spaces to nest
- [ ] task :: Unchecked task (GitHub)
- [x] done :: Checked task (GitHub)

## Links and images
[text](https://example.com) :: Link
[text](https://example.com "Title") :: Link with a hover title
<https://example.com> :: Autolink
![alt text](image.png) :: Image
[text][ref] :: Reference link
[ref]: https://example.com :: Reference definition

## Code blocks
\`\`\`js :: Fenced code block with a language
    code :: Indented code block (four spaces)

## Tables (GitHub)
| A | B | :: Header row
| --- | --- | :: Divider row
| :--- | :---: | ---: | :: Left, centre, right alignment

## Extras
[^1] :: Footnote reference (GitHub)
[^1]: Note text :: Footnote text
<details><summary>More</summary> :: Collapsible section (HTML)
\\* :: Escape a special character
> [!NOTE] :: Alert block (GitHub: NOTE, TIP, WARNING)
`,
  },
  {
    id: "regex",
    name: "Regex",
    kind: "cmd",
    blurb: "Regular expressions (JavaScript flavour)",
    body: `
## Characters
. :: Any character except a newline
\\d / \\D :: Digit / not a digit
\\w / \\W :: Word character [A-Za-z0-9_] / not one
\\s / \\S :: Whitespace / not whitespace
[abc] :: One of a, b or c
[^abc] :: Anything except a, b or c
[a-z] :: A character in the range
\\. :: A literal dot (escape special characters)

## Anchors
^ :: Start of the string (or line with m)
$ :: End of the string (or line with m)
\\b :: Word boundary
\\B :: Not a word boundary

## Quantifiers
* :: 0 or more
+ :: 1 or more
? :: 0 or 1
{3} :: Exactly 3
{2,} :: 2 or more
{2,5} :: Between 2 and 5
*? / +? :: Lazy: as few as possible

## Groups
(abc) :: Capture group
(?:abc) :: Group without capturing
(?<name>abc) :: Named capture group
\\1 :: Back-reference to group 1
a|b :: a or b

## Lookaround
(?=abc) :: Followed by abc
(?!abc) :: Not followed by abc
(?<=abc) :: Preceded by abc
(?<!abc) :: Not preceded by abc

## Flags
g :: Global: every match
i :: Ignore case
m :: Multiline: ^ and $ match at line breaks
s :: Dot also matches newlines
u :: Unicode mode (\\p{L} letter classes)
y :: Sticky: match only at lastIndex

## Common patterns
^\\S+@\\S+\\.\\S+$ :: Rough email check
^\\d{4}-\\d{2}-\\d{2}$ :: Date like 2026-12-06
^#?[0-9a-fA-F]{6}$ :: Hex colour
https?://\\S+ :: URL in text
^\\s+|\\s+$ :: Leading or trailing spaces
`,
  },
  {
    id: "bash",
    name: "Shell (bash)",
    kind: "cmd",
    blurb: "Files, text, processes, scripting basics",
    body: `
## Navigate and files
pwd :: Print the current folder
ls -la :: List all files with details
cd - :: Go back to the previous folder
mkdir -p a/b/c :: Make nested folders
cp -r src dest :: Copy a folder
mv old new :: Move or rename
rm -rf folder :: Delete a folder and its contents (careful)
ln -s target link :: Create a symbolic link
find . -name "*.log" :: Find files by name
du -sh * :: Size of each item here
df -h :: Free disk space

## Read and search text
cat file :: Print a file
less file :: Page through a file (q quits)
head -n 20 file :: First 20 lines
tail -f file :: Follow a growing file
grep -rn "text" . :: Search text in files, with line numbers
wc -l file :: Count lines
sort file | uniq -c :: Count repeated lines
cut -d, -f2 file.csv :: Second column of a CSV
sed 's/old/new/g' file :: Replace text in the output
awk '{print $1}' file :: First field of each line

## Pipes and redirects
cmd > file :: Write output to a file (overwrite)
cmd >> file :: Append output to a file
cmd 2> err.log :: Send errors to a file
cmd > out.log 2>&1 :: Output and errors to one file
cmd1 | cmd2 :: Pipe output into the next command
cmd1 && cmd2 :: Run cmd2 only if cmd1 succeeded
cmd1 || cmd2 :: Run cmd2 only if cmd1 failed
cmd | tee file :: Show output and save it

## Processes
ps aux :: List processes
top :: Live process view (htop if installed)
kill <pid> :: Ask a process to stop
kill -9 <pid> :: Force a process to stop
cmd & :: Run in the background
jobs / fg / bg :: List, foreground, background jobs
Ctrl+c :: Stop the running command
Ctrl+z :: Suspend the running command
nohup cmd & :: Keep running after logout

## Permissions
chmod +x script.sh :: Make a file executable
chmod 644 file :: rw-r--r--
chown user:group file :: Change owner
sudo cmd :: Run as administrator

## Scripting
#!/usr/bin/env bash :: First line of a script
set -euo pipefail :: Stop on errors and unset variables
name="value" :: Set a variable (no spaces around =)
echo "$name" :: Use a variable (keep the quotes)
$(cmd) :: Insert a command's output
for f in *.txt; do echo "$f"; done :: Loop over files
if [ -f file ]; then echo yes; fi :: Test if a file exists
$? :: Exit code of the last command
$1 $2 "$@" :: Script arguments

## History and keys
Ctrl+r :: Search command history
!! :: Repeat the last command (sudo !!)
Ctrl+a / Ctrl+e :: Start or end of the line
Ctrl+w :: Delete the previous word
Ctrl+l :: Clear the screen
`,
  },
  {
    id: "docker",
    name: "Docker",
    kind: "cmd",
    blurb: "Images, containers, volumes, Compose",
    body: `
## Containers
docker run -d -p 8080:80 --name web nginx :: Run a container in the background, port 8080 to 80
docker run -it --rm ubuntu bash :: Interactive throwaway container
docker ps :: Running containers
docker ps -a :: All containers, including stopped
docker stop web :: Stop a container
docker start web :: Start a stopped container
docker rm web :: Remove a container
docker logs -f web :: Follow a container's logs
docker exec -it web sh :: Open a shell inside a running container
docker cp web:/path ./local :: Copy a file out of a container
docker stats :: Live CPU and memory per container

## Images
docker build -t app:1.0 . :: Build an image from the Dockerfile here
docker images :: List images
docker pull node:22 :: Download an image
docker tag app:1.0 user/app:1.0 :: Add another name to an image
docker push user/app:1.0 :: Upload an image to a registry
docker rmi app:1.0 :: Remove an image
docker history app:1.0 :: Layers of an image

## Volumes and networks
docker volume ls :: List volumes
docker volume create data :: Create a named volume
docker run -v data:/var/lib/data app :: Mount a named volume
docker run -v "$PWD":/app app :: Mount the current folder
docker network ls :: List networks
docker network create net1 :: Create a network

## Compose
docker compose up -d :: Start every service in the background
docker compose down :: Stop and remove the services
docker compose ps :: Service status
docker compose logs -f api :: Follow one service's logs
docker compose exec api sh :: Shell inside a service
docker compose build :: Rebuild images
docker compose pull :: Pull newer images

## Clean up
docker system df :: Disk used by Docker
docker system prune :: Remove stopped containers, unused networks and dangling images
docker image prune -a :: Remove every unused image
docker volume prune :: Remove unused volumes (data loss)
`,
  },
  {
    id: "kubectl",
    name: "kubectl",
    kind: "cmd",
    blurb: "Kubernetes: inspect, deploy, debug",
    body: `
## Context
kubectl config get-contexts :: List clusters you can talk to
kubectl config use-context prod :: Switch cluster
kubectl config set-context --current --namespace=app :: Set the default namespace
kubectl get ns :: List namespaces

## Inspect
kubectl get pods :: Pods in the namespace
kubectl get pods -A :: Pods in every namespace
kubectl get pods -o wide :: Pods with node and IP
kubectl get deploy,svc,ing :: Deployments, services and ingresses
kubectl describe pod <pod> :: Details and recent events of a pod
kubectl get events --sort-by=.lastTimestamp :: Recent events, newest last
kubectl get pod <pod> -o yaml :: Full manifest of a pod
kubectl top pods :: CPU and memory per pod

## Logs and debug
kubectl logs <pod> :: Pod logs
kubectl logs -f deploy/<name> :: Follow a deployment's logs
kubectl logs <pod> --previous :: Logs of the crashed container
kubectl exec -it <pod> -- sh :: Shell inside a pod
kubectl port-forward svc/<name> 8080:80 :: Reach a service on localhost:8080
kubectl debug -it <pod> --image=busybox :: Attach a debug container

## Deploy and change
kubectl apply -f app.yaml :: Create or update from a file
kubectl apply -k ./overlay :: Apply a kustomization
kubectl delete -f app.yaml :: Delete what a file created
kubectl scale deploy/<name> --replicas=3 :: Change the replica count
kubectl set image deploy/<name> app=img:2 :: Roll out a new image
kubectl rollout status deploy/<name> :: Watch a rollout
kubectl rollout undo deploy/<name> :: Roll back to the previous version
kubectl rollout restart deploy/<name> :: Restart every pod

## Create quickly
kubectl create deploy web --image=nginx :: Create a deployment
kubectl expose deploy web --port=80 :: Create a service for it
kubectl create secret generic s --from-literal=k=v :: Create a secret
kubectl create configmap c --from-file=app.conf :: Create a config map
kubectl run tmp --rm -it --image=busybox -- sh :: Throwaway pod with a shell
`,
  },
  {
    id: "curl",
    name: "curl",
    kind: "cmd",
    blurb: "HTTP requests from the terminal",
    body: `
## Requests
curl https://example.com :: GET and print the body
curl -I https://example.com :: Headers only (HEAD)
curl -i https://example.com :: Headers and body
curl -L https://example.com :: Follow redirects
curl -o page.html https://example.com :: Save to a file
curl -O https://example.com/file.zip :: Save with the remote file name
curl -C - -O https://example.com/big.iso :: Resume a download

## Send data
curl -X POST -d "a=1&b=2" https://api.example.com :: Form POST
curl -H "Content-Type: application/json" -d '{"a":1}' https://api.example.com :: JSON POST
curl --json '{"a":1}' https://api.example.com :: JSON POST (curl 7.82+)
curl -F "file=@photo.jpg" https://api.example.com :: Upload a file (multipart)
curl -X PUT -d @body.json https://api.example.com :: Send a file as the body
curl -X DELETE https://api.example.com/items/1 :: DELETE request

## Headers and auth
curl -H "Authorization: Bearer TOKEN" https://api.example.com :: Bearer token
curl -u user:pass https://example.com :: Basic auth
curl -b "session=abc" https://example.com :: Send a cookie
curl -c cookies.txt https://example.com :: Save cookies
curl -A "MyAgent/1.0" https://example.com :: Set the user agent

## Debug
curl -v https://example.com :: Verbose: request and response details
curl -s https://example.com :: Silent: no progress bar
curl -w "%{http_code}\\n" -o /dev/null -s https://example.com :: Print only the status code
curl --max-time 10 https://example.com :: Give up after 10 seconds
curl -k https://self-signed.local :: Skip TLS checks (testing only)
`,
  },
  {
    id: "ssh",
    name: "SSH",
    kind: "cmd",
    blurb: "Remote login, keys, tunnels, copying files",
    body: `
## Connect
ssh user@host :: Log in to a server
ssh -p 2222 user@host :: Use a different port
ssh -i ~/.ssh/key user@host :: Use a specific key
ssh user@host "uptime" :: Run one command remotely
ssh -J jump@bastion user@host :: Go through a jump host

## Keys
ssh-keygen -t ed25519 -C "you@example.com" :: Create a new key pair
ssh-copy-id user@host :: Install your public key on a server
ssh-add ~/.ssh/key :: Add a key to the agent
ssh-keygen -R host :: Forget a host's old fingerprint

## Tunnels
ssh -L 8080:localhost:80 user@host :: Local port 8080 reaches the server's port 80
ssh -R 9000:localhost:3000 user@host :: Server port 9000 reaches your port 3000
ssh -D 1080 user@host :: SOCKS proxy on local port 1080
ssh -N -f -L 5432:db:5432 user@host :: Background tunnel, no shell

## Copy files
scp file user@host:/path :: Copy a file to a server
scp user@host:/path/file . :: Copy a file from a server
scp -r folder user@host:/path :: Copy a folder
rsync -avz folder/ user@host:/path/ :: Sync a folder (only changes)
rsync -avz --delete src/ user@host:/dest/ :: Mirror, deleting extra files

## ~/.ssh/config
Host web :: Start a host alias (ssh web)
  HostName 203.0.113.10 :: Real address
  User deploy :: Login name
  Port 2222 :: Port
  IdentityFile ~/.ssh/web_key :: Key to use
`,
  },
  {
    id: "vscode",
    name: "VS Code",
    kind: "keys",
    blurb: "Editor shortcuts (Windows and Linux; use Cmd for Ctrl on a Mac)",
    body: `
## General
Ctrl+Shift+P :: Command palette
Ctrl+P :: Go to file
Ctrl+, :: Settings
Ctrl+\` :: Toggle the terminal
Ctrl+B :: Toggle the sidebar
Ctrl+K Ctrl+S :: Keyboard shortcuts

## Editing
Ctrl+D :: Select the next match (multi-cursor)
Ctrl+Shift+L :: Select every match
Alt+Click :: Add a cursor
Ctrl+Alt+Up/Down :: Add a cursor above or below
Alt+Up/Down :: Move the line up or down
Shift+Alt+Up/Down :: Copy the line up or down
Ctrl+Shift+K :: Delete the line
Ctrl+/ :: Toggle line comment
Ctrl+] / Ctrl+[ :: Indent or outdent
Shift+Alt+F :: Format the document
Ctrl+Space :: Trigger suggestions
Ctrl+. :: Quick fix

## Navigate
Ctrl+G :: Go to line
Ctrl+Shift+O :: Go to symbol in the file
Ctrl+T :: Go to symbol in the workspace
F12 :: Go to definition
Alt+F12 :: Peek definition
Shift+F12 :: Show references
F2 :: Rename symbol
Alt+Left/Right :: Go back or forward
Ctrl+Shift+\\ :: Jump to the matching bracket

## Search
Ctrl+F :: Find
Ctrl+H :: Replace
Ctrl+Shift+F :: Find in files
F8 :: Next problem

## Windows
Ctrl+\\ :: Split the editor
Ctrl+1/2/3 :: Focus an editor group
Ctrl+W :: Close the editor
Ctrl+Shift+T :: Reopen the closed editor
Ctrl+Tab :: Switch between open editors
`,
  },
];

# Day 1 · How your first server answers a browser

## Start with one small win

Open http://127.0.0.1:3000/api/health while the server is running. You should see `{"status":"ok"}`. Your browser asked a question and our program answered it.

- `127.0.0.1` means this computer.
- `3000` is the port. A port helps the computer find the right running program.
- `/api/health` is the path. The server uses it to decide which answer to send.
- `GET` is how a browser asks to read something.
- JSON is a format for sharing data. Here the name is `status` and its value is `ok`.

## Find your files

A folder holds files. A terminal is a window where you can type instructions. On this computer, PowerShell reads those instructions. Try these three lines one at a time.

```powershell
Set-Location 'C:\Users\Admin\Downloads\acciojob'
Get-Location
Get-ChildItem src
```

The first line selects the project folder. The second prints its address. The third lists the files in the source folder. None changes your code.

## Read src/app.ts from top to bottom

```ts
import express from "express"

export const app = express()

app.get("/api/health", (_request, response) => {
  response.json({ status: "ok" })
})
```

1. `import` brings in Express, a package of code that helps handle web requests.
2. `express()` creates our app. The parentheses tell JavaScript to run a function. A function is a set of instructions that can run when needed.
3. `const app` gives the app a name that we will keep using. `export` lets the server and the test use this same app.
4. `app.get` tells Express which path to listen for. The code after `=>` runs each time a browser asks for this path.
5. `_request` carries the incoming question. The underscore reminds us that this answer needs no details from it. `response` lets us send the reply.
6. `response.json` sends the answer. The braces around `status` create an object, a group of named values.
7. The last brace and parenthesis close the function and the call to `app.get`.

Open `src/server.ts` next. It imports our app. TypeScript turns the source into JavaScript when we build it, so the import uses the final `.js` name. `process.env` holds settings. The operator `??` supplies a default when a setting is missing. `Number` converts port text to a number. The next check stops the app if that number is invalid. Finally `app.listen` waits for browser requests and prints a message when ready.

## What the commands do

| Command | Meaning | How to tell it worked |
| --- | --- | --- |
| `node --version` | Ask which JavaScript runtime is installed | A version starting with v |
| `npm.cmd ci` | Install the package versions saved in package-lock.json on a fresh clone | A node_modules folder |
| `npm.cmd test` | Start a temporary server, request the health path and check its answer | One test passes |
| `npm.cmd run build` | Check TypeScript and write JavaScript to dist | No errors |
| `npm.cmd start` | Run the built server | A local address appears |
| `npm.cmd run db:check` | Ask PostgreSQL for the name of the connected database | The name krikbuzz |

The database check has four steps. Make a client using private settings, connect, ask the database its name and close the connection. The `finally` block closes it even when something fails. The local password stays in `.env`. Only the empty example belongs on GitHub.

## What Git does

Git remembers selected versions of your files. A repository is the project and its history. A commit is one saved version with a message describing the change. GitHub hosts an online copy.

| Command | What it means |
| --- | --- |
| `git init -b main` | Start local history with the main branch. Already done here |
| `git status` | See which files changed |
| `git diff` | Read the exact lines changed since staging |
| `git add src/app.ts` | Select this file for the next saved version |
| `git diff --staged` | Review what the next commit will contain |
| `git commit -m "Explain the change"` | Save the selected changes locally with a real description |
| `git log -1 --oneline` | Read the most recent saved version |
| `git push` | Send local commits to a configured online repository |

## Your first experiment

With the server running, change only the browser address from `/api/health` to `/api/score`. Predict what you will see, then try it. The second address returns 404 because we have not taught Express to answer that path. Go back to `/api/health` and it still works.

Try explaining to someone why a successful health check tells you the server is awake but says nothing about the cricket score or the database.

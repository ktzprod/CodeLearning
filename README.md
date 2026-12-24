# CodeLearning

This website aims to help young people learn to code without AI, with a focus on game knowledge.

Learners from about 10 years old start with their first `print` in Python and finish with a 3D game of their own. They press Play and see at once what their code does. The website and all lessons are in English, French and Spanish.

![The map, with the mascot and the first chapters](docs/map.png)
![An exercise about 3D terrain](docs/exercise-3d.png)

> **Status:** first alpha. It runs on one computer and is not ready for the public internet yet. See [What is missing](#what-is-missing).

## What it does

- **Accounts without email.** A player name and a password are enough.
- **20 chapters, 67 exercises.** Finishing a chapter unlocks the next one. The server enforces this too.
- **Three languages.** Choose Français, English or Español on the first page, or later on the map. Python's own words stay in English, like in real programs.
- **Code runs when you say so.** Nothing runs while you write. Press Play or Ctrl+Enter, and the page shows the printed output, the variables in memory, and a 2D or 3D stage that marks the line of code it is playing.
- **Real games.** When a program has an `update()` function, the stage runs it 30 times per second, with keyboard and touch controls.
- **Funny progress.** A mascot grows from a Suspicious Egg to the Grand Blob of 3D, and each chapter adds strange loot to your shelf.
- **Friendly mistakes.** Errors are explained in simple words, and endless loops are stopped.

| World | Chapters | Topics |
| --- | --- | --- |
| Python Village | 1 to 7 | print, variables, decisions, loops, functions, lists, dictionaries, classes |
| Arcade Island | 8 to 11 | game loop, keyboard, gravity, jumping, collisions, a space shooter |
| Algorithm Jungle | 12 to 14 | tile maps, breadth-first search, A*, chasing, state machines |
| 3D Galaxy | 15 to 20 | 3D space, vectors, rotation, cameras, physics, projection, ray marching, a 3D game |

An exercise gives 3 stars, 2 after a hint, or 1 after seeing the solution.

## Start it

You need [uv](https://docs.astral.sh/uv/), which runs the Python server.

**Windows.** This also downloads a Node.js for this project only. Your own Node.js is not changed.

```powershell
powershell -ExecutionPolicy Bypass -File start.ps1
```

**macOS and Linux.** You also need Node.js 22 or newer.

```bash
npm ci
uv sync --project server
npm run build
npm start
```

Then open <http://localhost:8000>.

## Work on it

On Windows, first put the project's Node.js on the path of your terminal:

```powershell
. .\scripts\env.ps1
```

| Command | What it does |
| --- | --- |
| `npm run dev` | Starts the server and the website, and reloads when you change a file (<http://localhost:5173>) |
| `npm run build` | Checks the types and builds the website into `web/dist` |
| `npm run book` | Makes a PDF of all lessons in each language, in `books/`. See below |
| `npm run test:server` | Tests the server, the Python runtime and the solution of every exercise |
| `npm run test:e2e` | Builds the website into a folder for tests, and tests it with Playwright |

Playwright needs its browser once: `npx playwright install chromium`.

### Where things are

```
content/   the lessons, one TOML file per chapter, with translations in content/fr and content/es
runtime/   the Python that runs learners' code: the stage, the runner and the checks
server/    accounts, progress and unlocking (FastAPI and SQLite)
web/       the website (React, CodeMirror, Pyodide and Three.js)
e2e/       the Playwright tests
scripts/   setup helpers and the PDF maker
```

Learners' code runs in their own browser, in Python compiled to WebAssembly ([Pyodide](https://pyodide.org)). It never runs on the server.

### Write a lesson

Copy an exercise in `content/` and change it. Files are used in the order of their names. Each exercise has:

- `text`: the explanation in Markdown, with a line that starts with **Your mission:**
- `starter`: the code learners begin with
- `solution`: a correct answer
- `check`: Python that examines the answer, such as `expect(get("score") == 3, "Try again!")`
- `hint`, `title`, `id` and `view` (`2d` or `3d`)

The tools for checks are in `Attempt.tools()` in `runtime/runner.py`. `npm run test:server` proves that the solution passes and that the starter does not.

An exercise that only prints can have a `scene`: Python that shows the printed `lines` on the stage. It runs when the learner's program puts nothing there. See `hello` in `content/01-first-words.toml`.

### Translate a lesson

`content/fr/` and `content/es/` have one file for each chapter, with the same name as the English one. Each exercise has a table with its `id`:

- `title`, `text` and `hint`
- `messages`: the message of every `expect(...)` in the check, in the same order. Keep the parts between `{ }`
- `code`: words to replace inside the starter, the solution and the check, such as comments and speech. Names of variables stay in English

The words of the website are in `web/src/texts.ts`, and the messages of the Python runtime are in `runtime/messages.py`. The tests notice missing translations and solve every exercise in every language.

### Read all lessons without playing

`npm run book` makes `books/CodeLearning-en.pdf`, `-fr.pdf` and `-es.pdf`, which git ignores. Each has every lesson, the first code, the hint, the solution, a picture of the stage and room for notes. It takes a few minutes. For one language, use `npm run book -- fr`. Keep these books away from learners, because they have all the answers.

## Accounts and data

Progress is stored in `data/codelearning.db`, which git ignores. Copy that file to make a backup.

There is no email, so a grown-up resets a forgotten password on the computer that runs the server:

```
uv run --directory server python -m app.reset_password <player name>
```

| Setting | Meaning |
| --- | --- |
| `CODELEARNING_DB` | Another place for the database |
| `CODELEARNING_HTTPS=1` | Sends the login cookie over HTTPS only. Use it when the site has HTTPS |
| `CODELEARNING_SIGNUPS_PER_HOUR` | New players allowed from one address each hour. 60 if not set |

## Security

- Passwords are stored as scrypt hashes, and sessions as hashes of random tokens in a cookie that scripts cannot read.
- Learners' programs run in the browser only, in a worker without network. They are never run on the server.
- `server/app/shield.py` sends a strict Content-Security-Policy, refuses huge requests, and refuses changes asked by other websites.
- Password guessing and mass sign-ups are limited for each address. Behind a proxy on another computer, start uvicorn with `--forwarded-allow-ips <address of the proxy>`, or all visitors look like one.
- `server/tests/test_security.py` tries the attacks. Check the packages with `npm audit` and `uvx pip-audit`.

## What is missing

- Hosting, HTTPS, automatic backups and a privacy policy. Rules for children's data apply before opening it to the public.
- Learners cannot change their password or delete their account by themselves.
- Answers are checked in the browser, so a learner who knows web tools could mark an exercise as solved without solving it.

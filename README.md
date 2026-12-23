# dbsnap

Save points for your local Postgres database. Save its state under a name, break things, and go
back in seconds. It talks to the database, not to your code, so it works with any language.

```sh
dbsnap save before-checkout
# test, break, delete...
dbsnap restore before-checkout
```

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/database-dark.png">
  <img src="docs/images/database-light.png" alt="dbsnap page: the snapshots of a database on the left and what changed since one of them, table by table">
</picture>

## Install

From a clone:

```sh
go install .
```

## Configure

The page needs no configuration: run `dbsnap ui` from any folder. For the other commands, put a `.dbsnap.yaml` in the root of each project:

```yaml
url: postgres://localhost:5432/my_app
```

It also works from any subfolder. If the URL has a password, add the file to `.gitignore`, or leave
the password out and use `~/.pgpass` or `PGPASSWORD`.

## Commands

| Command | What it does |
|---|---|
| `dbsnap save <name>` | Copies the database into a new snapshot |
| `dbsnap restore <name>` | Replaces the database with the snapshot, which is kept |
| `dbsnap list` | Shows the snapshots of this project, with date and size |
| `dbsnap delete <name>` | Deletes a snapshot |
| `dbsnap ui` | Finds your databases and does all of this in the browser |

`restore` and `delete` ask first; `-y` skips the question.

### The page

`dbsnap ui` finds the Postgres servers running on this computer, in containers too, and lists their
databases. Pin the ones you use to keep them on top. Choosing one opens a view of that database alone.
Databases with `test`, `e2e` or `template` as a word in their name are hidden, unless they are pinned or
have snapshots; a checkbox shows them.

![List of the databases on this computer, with their size and latest snapshot](docs/images/databases.png)

If a server needs a password, the page asks for it and keeps it in the system keychain. Ports that may
lead to another computer, such as an SSH tunnel, are blocked: only Postgres itself and container tools
are accepted. This check needs `lsof`, and a program run by another user is not visible to it.

Besides saving, restoring and deleting, it
compares each snapshot with the current database table by table, so you know what a restore would
undo, and it can save the current state before restoring. Tables over 200 MB are compared by row count
only.

![Confirmation before restoring: it offers to save the current state first](docs/images/restore.png)

The page is in English and Spanish, with light and dark themes. It follows the browser until you choose.

Press `?` for help, `S` to save, `/` to search and the arrow keys to move through the list. Only this machine can
open the page, and it stops with Ctrl+C.

## Good to know

- **Open connections are closed** by `save` and `restore`, because Postgres requires it. Your app has
  to reconnect.
- **Only local databases:** any host other than `localhost`, a loopback address or a Unix socket is
  rejected. So are SSH tunnels and other programs that may lead to another computer. That check needs `lsof`
  and does not see programs run by another user.
- **Made for your own computer:** the page has no password, so other users of the same machine could open
  it. Use dbsnap with databases you trust.
- **Disk space:** each snapshot is a full copy, stored as a database called `my_app__snap__<name>`.
  `restore` briefly needs room for one more copy.
- **A failed restore leaves your database as it was:** the copy is made first and swapped in at the end.
- **Permissions and settings of the database itself** (`GRANT ... ON DATABASE`, `ALTER DATABASE ... SET`,
  connection limit): `restore` keeps the current ones, or those of the snapshot if you dropped the database.
- **Not included:** roles.
- **Permissions:** the user needs `CREATEDB` and must own the database, or be a superuser.

## Changing the page

The source is in `web/` (React, TypeScript, Vite). Its build is committed in `static/`, so installing
dbsnap does not need Node. After a change:

```sh
cd web && npm ci && npm run build
```

## Tests

The tests create and drop databases, so give them a disposable server:

```sh
DBSNAP_TEST_URL=postgres://localhost:5499/postgres go test ./...
```

Without that variable, only the tests that need no server run.

## License

[MIT](LICENSE). The fonts have [their own](static/fonts-license.txt).

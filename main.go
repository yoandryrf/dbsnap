// Command dbsnap saves and restores named snapshots of a local Postgres database.
package main

import (
	"bufio"
	"context"
	"errors"
	"fmt"
	"io"
	"os"
	"strings"
	"text/tabwriter"
)

const usage = `dbsnap saves and restores named snapshots of a local Postgres database.

Usage:
  dbsnap save <name>            copy the database into a new snapshot
  dbsnap restore <name> [-y]    replace the database with a snapshot
  dbsnap list                   show the snapshots of this project
  dbsnap delete <name> [-y]     delete a snapshot
  dbsnap ui                     find your databases and do all of this in the browser

-y, --yes skips the confirmation. save and restore close all open connections
to the database. All commands but ui read the database from .dbsnap.yaml in this
folder or the nearest parent:

  url: postgres://localhost:5432/my_app
`

func main() {
	dir, err := os.Getwd()
	if err == nil {
		err = run(context.Background(), dir, os.Args[1:], os.Stdin, os.Stdout)
	}
	if err != nil {
		fmt.Fprintln(os.Stderr, "dbsnap:", err)
		os.Exit(1)
	}
}

// run executes one command line using the configuration found from dir.
func run(ctx context.Context, dir string, args []string, in io.Reader, out io.Writer) error {
	var words []string
	yes := false
	for _, a := range args {
		switch {
		case a == "-h" || a == "--help":
			fmt.Fprint(out, usage)
			return nil
		case a == "-y" || a == "--yes":
			yes = true
		case strings.HasPrefix(a, "-"):
			return fmt.Errorf("unknown option %s; see dbsnap --help", a)
		default:
			words = append(words, a)
		}
	}
	if len(words) == 0 {
		fmt.Fprint(out, usage)
		return nil
	}
	cmd, names := words[0], words[1:]
	want := 1
	switch cmd {
	case "save", "restore", "delete":
	case "list", "ui":
		want = 0
	default:
		return fmt.Errorf("unknown command %q; see dbsnap --help", cmd)
	}
	if len(names) != want {
		return fmt.Errorf("%s takes %d snapshot name(s), got %d; see dbsnap --help", cmd, want, len(names))
	}

	if cmd == "ui" {
		return serveUI(out)
	}
	cfg, err := loadConfig(dir)
	if err != nil {
		return err
	}
	store, err := openStore(ctx, cfg)
	if err != nil {
		return err
	}
	defer store.Close(ctx)

	switch cmd {
	case "save":
		if err := store.Save(ctx, names[0]); err != nil {
			return err
		}
		fmt.Fprintf(out, "Saved %s as %q.\n", cfg.Database, names[0])
	case "restore":
		if _, err := store.Find(ctx, names[0]); err != nil {
			return err
		}
		if err := confirm(in, out, yes, fmt.Sprintf("Replace everything in %s with snapshot %q?", cfg.Database, names[0])); err != nil {
			return err
		}
		if err := store.Restore(ctx, names[0]); err != nil {
			return err
		}
		fmt.Fprintf(out, "Restored %s from %q.\n", cfg.Database, names[0])
	case "delete":
		if _, err := store.Find(ctx, names[0]); err != nil {
			return err
		}
		if err := confirm(in, out, yes, fmt.Sprintf("Delete snapshot %q of %s?", names[0], cfg.Database)); err != nil {
			return err
		}
		if err := store.Delete(ctx, names[0]); err != nil {
			return err
		}
		fmt.Fprintf(out, "Deleted %q.\n", names[0])
	case "list":
		snaps, err := store.List(ctx)
		if err != nil {
			return err
		}
		if len(snaps) == 0 {
			fmt.Fprintf(out, "No snapshots of %s yet.\n", cfg.Database)
			return nil
		}
		w := tabwriter.NewWriter(out, 0, 0, 3, ' ', 0)
		fmt.Fprintln(w, "NAME\tCREATED\tSIZE")
		for _, s := range snaps {
			created := "-"
			if !s.Created.IsZero() {
				created = s.Created.Local().Format("2006-01-02 15:04:05")
			}
			fmt.Fprintf(w, "%s\t%s\t%s\n", s.Name, created, s.Size)
		}
		return w.Flush()
	}
	return nil
}

// confirm asks question and returns an error unless the answer is yes or skip is set.
func confirm(in io.Reader, out io.Writer, skip bool, question string) error {
	if skip {
		return nil
	}
	fmt.Fprintf(out, "%s [y/N] ", question)
	answer, _ := bufio.NewReader(in).ReadString('\n')
	switch strings.ToLower(strings.TrimSpace(answer)) {
	case "y", "yes":
		return nil
	}
	return errors.New("cancelled, nothing changed")
}

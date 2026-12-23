import { useEffect, useState } from "react";
import { DatabaseView } from "./DatabaseView";
import { Home } from "./Home";
import { TopBar } from "./TopBar";

/** Reads the open database from an address like #/5432/my_app. */
function parseRoute() {
  const [, server, db] = location.hash.split("/");
  if (!server || !db) return undefined;
  try {
    return { server, db: decodeURIComponent(db) };
  } catch {
    return undefined;
  }
}

/** Shows the list of databases or, once one is chosen, only that database. */
export function App() {
  const [route, setRoute] = useState(parseRoute);
  useEffect(() => {
    const follow = () => setRoute(parseRoute());
    window.addEventListener("hashchange", follow);
    return () => window.removeEventListener("hashchange", follow);
  }, []);
  return (
    <div className="shell">
      <TopBar />
      <div className="view">
        {route ? <DatabaseView key={`${route.server}/${route.db}`} {...route} /> : <Home />}
      </div>
    </div>
  );
}

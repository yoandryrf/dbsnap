import { useEffect, useRef } from "react";
import { getLang, useT } from "./i18n";
import { Icon } from "./Icon";

const guides = {
  en: (
    <>
      <p>dbsnap saves the state of a database under a name and takes you back to it whenever you want. It is like a save point in a game: save, try things, and undo everything in seconds.</p>
      <h3>First steps</h3>
      <ol>
        <li>Open a database from the list.</li>
        <li>Press <b>Save snapshot</b> and give it a name, such as <code>before-migration</code>.</li>
        <li>Work with your app as usual: change, delete, break things.</li>
        <li>To go back, choose the snapshot and press <b>Restore</b>. It is kept, so you can repeat this as often as you need.</li>
      </ol>
      <p>Only the data is saved. Your code is not touched; that is what git is for.</p>
      <h3>List of databases</h3>
      <ul>
        <li><b>Where they come from:</b> dbsnap looks for the Postgres servers running on this computer, in containers too.</li>
        <li><b>Star:</b> pins a database to the top.</li>
        <li><b>Hide test databases:</b> hides names with <code>test</code>, <code>e2e</code> or <code>template</code> as a word. Pinned ones and those with snapshots always show.</li>
        <li><b>Mark with lines:</b> always the same for the same name. It also appears when you save, restore or delete, so you can check you are in the right database.</li>
      </ul>
      <h3>Changes since a snapshot</h3>
      <ul>
        <li><b>Bar to the right:</b> the table has more rows than in the snapshot. <b>To the left:</b> it has fewer.</li>
        <li><b>Contents edited:</b> it has the same number of rows, but some are different.</li>
        <li>Tables over 200 MB are compared by row count only.</li>
        <li>If your app changes something while you look, press <b>Compare again</b>.</li>
      </ul>
      <h3>Before you save or restore</h3>
      <ul>
        <li><b>Open connections are closed</b>, because Postgres requires it. If your app shows an error at that moment, reload it. Queue workers may need a restart.</li>
        <li><b>Save the current state first</b> is ticked when you restore, so that can be undone too.</li>
        <li><b>If a restore fails halfway, your database stays as it was.</b></li>
        <li><b>Each snapshot is a full copy</b> and takes as much disk space as the database. Delete the ones you no longer need.</li>
        <li>Settings and permissions set on the database itself (<code>ALTER DATABASE … SET</code>, <code>GRANT … ON DATABASE</code>) are not kept when restoring.</li>
      </ul>
      <h3>Only this computer</h3>
      <p>dbsnap blocks ports that may lead to another computer, such as an SSH tunnel to production. Passwords are kept in your system keychain.</p>
      <h3>Keyboard</h3>
      <ul className="keys">
        <li><kbd>S</kbd> Save a snapshot</li>
        <li><kbd>/</kbd> Search</li>
        <li><kbd>↑</kbd> <kbd>↓</kbd> Move through the history</li>
        <li><kbd>?</kbd> Open this help</li>
        <li><kbd>Esc</kbd> Close a window</li>
      </ul>
      <h3>From the terminal</h3>
      <p><code>dbsnap save</code>, <code>restore</code>, <code>list</code> and <code>delete</code> do the same for the project in the current folder. Run <code>dbsnap --help</code> to see how.</p>
    </>
  ),
  es: (
    <>
      <p>dbsnap guarda el estado de una base de datos con un nombre y te devuelve a él cuando quieras. Es como guardar la partida en un juego: guardas, pruebas cosas y lo deshaces todo en segundos.</p>
      <h3>Primeros pasos</h3>
      <ol>
        <li>Abre una base de datos de la lista.</li>
        <li>Pulsa <b>Guardar snapshot</b> y ponle un nombre, por ejemplo <code>antes-de-migrar</code>.</li>
        <li>Trabaja con tu app como siempre: cambia, borra, rompe cosas.</li>
        <li>Para volver, elige el snapshot y pulsa <b>Restaurar</b>. Se conserva, así que puedes repetirlo las veces que necesites.</li>
      </ol>
      <p>Solo se guardan los datos. Tu código no se toca; para eso está git.</p>
      <h3>Lista de bases de datos</h3>
      <ul>
        <li><b>De dónde salen:</b> dbsnap busca los servidores Postgres encendidos en este equipo, también en contenedores.</li>
        <li><b>Estrella:</b> fija una base arriba.</li>
        <li><b>Ocultar bases de test:</b> esconde los nombres que tienen <code>test</code>, <code>e2e</code> o <code>template</code> como palabra. Las fijadas y las que tienen snapshots se ven siempre.</li>
        <li><b>Símbolo con líneas:</b> siempre es el mismo para el mismo nombre. También sale al guardar, restaurar o borrar, para que compruebes que estás en la base correcta.</li>
      </ul>
      <h3>Cambios desde un snapshot</h3>
      <ul>
        <li><b>Barra a la derecha:</b> la tabla tiene más filas que en el snapshot. <b>A la izquierda:</b> tiene menos.</li>
        <li><b>Contenido editado:</b> tiene el mismo número de filas, pero algunas son distintas.</li>
        <li>Las tablas de más de 200 MB se comparan solo por número de filas.</li>
        <li>Si tu app cambia algo mientras miras, pulsa <b>Comparar otra vez</b>.</li>
      </ul>
      <h3>Antes de guardar o restaurar</h3>
      <ul>
        <li><b>Se cierran las conexiones abiertas</b>, porque Postgres lo exige. Si tu app da un error en ese momento, recárgala. Puede que tengas que reiniciar los workers de colas.</li>
        <li><b>Guardar antes el estado actual</b> viene marcado al restaurar, así que eso también se puede deshacer.</li>
        <li><b>Si una restauración falla a mitad, tu base queda como estaba.</b></li>
        <li><b>Cada snapshot es una copia completa</b> y ocupa tanto disco como la base. Borra los que ya no necesites.</li>
        <li>La configuración y los permisos puestos sobre la base misma (<code>ALTER DATABASE … SET</code>, <code>GRANT … ON DATABASE</code>) no se conservan al restaurar.</li>
      </ul>
      <h3>Solo este equipo</h3>
      <p>dbsnap bloquea los puertos que pueden llevar a otro equipo, como un túnel SSH a producción. Las contraseñas se guardan en el llavero de tu sistema.</p>
      <h3>Teclado</h3>
      <ul className="keys">
        <li><kbd>S</kbd> Guardar un snapshot</li>
        <li><kbd>/</kbd> Buscar</li>
        <li><kbd>↑</kbd> <kbd>↓</kbd> Moverse por el historial</li>
        <li><kbd>?</kbd> Abrir esta ayuda</li>
        <li><kbd>Esc</kbd> Cerrar una ventana</li>
      </ul>
      <h3>Desde la terminal</h3>
      <p><code>dbsnap save</code>, <code>restore</code>, <code>list</code> y <code>delete</code> hacen lo mismo con el proyecto de la carpeta actual. Ejecuta <code>dbsnap --help</code> para ver cómo.</p>
    </>
  ),
};

/** Help window, in the current language. */
export function Guide({ onClose }: { onClose: () => void }) {
  const m = useT();
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current!;
    if (!dialog.open) dialog.showModal();
    return () => dialog.close();
  }, []);
  return (
    <dialog ref={ref} className="guide" aria-labelledby="guide-title" onCancel={(e) => { e.preventDefault(); onClose(); }}
      onMouseDown={(e) => e.target === ref.current && onClose()}>
      <div className="guide-head">
        <h2 id="guide-title">{m.helpTitle}</h2>
        <button className="icon-button" aria-label={m.close} title={m.close} onClick={onClose}><Icon name="close" /></button>
      </div>
      <div className="guide-body" tabIndex={0}>{guides[getLang()]}</div>
    </dialog>
  );
}

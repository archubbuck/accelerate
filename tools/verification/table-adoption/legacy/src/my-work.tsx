export function MyWork({ items, sortByTitle }: {
  items: readonly { id: string; title: string; status: string }[];
  sortByTitle: () => void;
}) {
  return <table><caption>My Work</caption><thead><tr>
    <th><button onClick={sortByTitle}>Sort work items</button></th><th>Status</th>
  </tr></thead><tbody>{items.map(item => <tr key={item.id}><th>{item.title}</th><td>{item.status}</td></tr>)}</tbody></table>;
}

export function TeamQueue({ items, sortByTitle }: {
  items: readonly { id: string; title: string; status: string }[];
  sortByTitle: (order: string) => void;
}) {
  return <><label>Order by <select onChange={event => sortByTitle(event.currentTarget.value)}>
    <option value="asc">Ascending</option><option value="desc">Descending</option>
  </select></label><table><caption>Team Queue</caption><thead><tr><th>Title</th><th>State</th></tr></thead>
    <tbody>{items.map(item => <tr key={item.id}><th>{item.title}</th><td>{item.status}</td></tr>)}</tbody></table></>;
}

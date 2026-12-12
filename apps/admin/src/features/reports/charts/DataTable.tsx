// The numbers behind a chart, for screen readers (visually hidden unless `visible`).
// Columns: the first dimension (row header), further dimensions (`cells`), then the value.
export type DataTableProps = {
  columns: readonly string[];
  rows: readonly { label: string; cells?: readonly string[]; value: string }[];
  visible?: boolean;
};

export function DataTable({ columns, rows, visible = false }: DataTableProps) {
  const table = (
    <table className="ncf-report-table">
      <thead>
        <tr>
          {columns.map((name, i) => (
            <th key={i} scope="col">
              {name}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((row, i) => (
          <tr key={i}>
            <th scope="row">{row.label}</th>
            {row.cells?.map((cell, k) => <td key={k}>{cell}</td>)}
            <td>{row.value}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
  // Hidden by a wrapper: a table itself never gets narrower than its content and would widen a phone's page.
  return visible ? table : <div className="ncf-report-hidden">{table}</div>;
}

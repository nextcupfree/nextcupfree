// The numbers behind a chart, for screen readers (visually hidden unless `visible`).
export type DataTableProps = {
  columns: readonly [string, string];
  rows: readonly { label: string; value: string }[];
  visible?: boolean;
};

export function DataTable({ columns, rows, visible = false }: DataTableProps) {
  return (
    <table className={visible ? "ncf-report-table" : "ncf-report-table ncf-report-table--hidden"}>
      <thead>
        <tr>
          <th scope="col">{columns[0]}</th>
          <th scope="col">{columns[1]}</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((row, i) => (
          <tr key={i}>
            <th scope="row">{row.label}</th>
            <td>{row.value}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

// The numbers behind a chart, for screen readers (visually hidden unless `visible`).
// Columns: the first dimension (row header), further dimensions (`cells`), then the value.
export type DataTableProps = {
  columns: readonly string[];
  rows: readonly { label: string; cells?: readonly string[]; value: string }[];
  visible?: boolean;
};

export function DataTable({ columns, rows, visible = false }: DataTableProps) {
  return (
    <table className={visible ? "ncf-report-table" : "ncf-report-table ncf-report-table--hidden"}>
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
}

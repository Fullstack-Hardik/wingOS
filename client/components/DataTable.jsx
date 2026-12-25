"use client";
import { useMemo, useState } from "react";
import {
  useReactTable,
  getCoreRowModel,
  getSortedRowModel,
  getFilteredRowModel,
  flexRender,
} from "@tanstack/react-table";
import { ArrowUpDown } from "lucide-react";

export default function DataTable({
  data = [],
  columns = [],
  emptyText = "No records to display.",
  searchPlaceholder = "Filter rows…",
  globalFilter: externalFilter,
}) {
  const [sorting, setSorting] = useState([]);
  const [internalFilter, setInternalFilter] = useState("");
  const globalFilter = externalFilter !== undefined ? externalFilter : internalFilter;

  const memoData = useMemo(() => data, [data]);
  const memoCols = useMemo(() => columns, [columns]);

  const table = useReactTable({
    data: memoData,
    columns: memoCols,
    state: { sorting, globalFilter },
    onSortingChange: setSorting,
    onGlobalFilterChange: externalFilter !== undefined ? undefined : setInternalFilter,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getFilteredRowModel: getFilteredRowModel(),
  });

  return (
    <div className="flow">
      {externalFilter === undefined && (
        <input
          placeholder={searchPlaceholder}
          value={internalFilter}
          onChange={(e) => setInternalFilter(e.target.value)}
          style={{ maxWidth: 340 }}
        />
      )}
      <div className="tableWrap">
        <table>
          <thead>
            {table.getHeaderGroups().map((hg) => (
              <tr key={hg.id}>
                {hg.headers.map((header) => (
                  <th key={header.id}>
                    {header.isPlaceholder ? null : header.column.getCanSort() ? (
                      <button
                        type="button"
                        className="sortBtn"
                        onClick={header.column.getToggleSortingHandler()}
                      >
                        {flexRender(header.column.columnDef.header, header.getContext())}
                        <ArrowUpDown size={12} />
                      </button>
                    ) : (
                      flexRender(header.column.columnDef.header, header.getContext())
                    )}
                  </th>
                ))}
              </tr>
            ))}
          </thead>
          <tbody>
            {table.getRowModel().rows.map((row) => (
              <tr key={row.id}>
                {row.getVisibleCells().map((cell) => (
                  <td key={cell.id}>
                    {flexRender(cell.column.columnDef.cell, cell.getContext())}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        {!table.getRowModel().rows.length && <p className="hint pad">{emptyText}</p>}
      </div>
    </div>
  );
}

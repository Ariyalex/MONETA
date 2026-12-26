import { CaretLeft, CaretRight } from "@phosphor-icons/react";

function Pagination({
  page = 1,
  totalPages = 1,
  totalItems = 0,
  pageSize = 10,
  onPageChange,
  itemLabel = "item",
}) {
  if (!totalItems) return null;

  const safeTotalPages = Math.max(1, totalPages);
  const currentPage = Math.min(Math.max(1, page), safeTotalPages);
  const from = (currentPage - 1) * pageSize + 1;
  const to = Math.min(currentPage * pageSize, totalItems);

  return (
    <div className="pagination-bar">
      <span className="pagination-info">
        Menampilkan {from}–{to} dari {totalItems} {itemLabel}
      </span>

      <div className="pagination-actions">
        <button
          type="button"
          className="secondary-button pagination-button"
          disabled={currentPage <= 1}
          onClick={() => onPageChange?.(currentPage - 1)}
        >
          <CaretLeft size={14} weight="bold" />
          Sebelumnya
        </button>

        <span className="pagination-page">
          Halaman {currentPage} / {safeTotalPages}
        </span>

        <button
          type="button"
          className="secondary-button pagination-button"
          disabled={currentPage >= safeTotalPages}
          onClick={() => onPageChange?.(currentPage + 1)}
        >
          Berikutnya
          <CaretRight size={14} weight="bold" />
        </button>
      </div>
    </div>
  );
}

export default Pagination;

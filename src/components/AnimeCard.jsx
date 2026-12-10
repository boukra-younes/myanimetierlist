export default function AnimeCard({ item, selected, showScore, onSelect, onDragStart, onDragEnd }) {
  return (
    <div
      className={"card" + (selected ? " sel" : "")}
      data-id={item.id}
      draggable
      tabIndex={0}
      title={item.title}
      onDragStart={(e) => {
        e.dataTransfer.effectAllowed = "move";
        e.dataTransfer.setData("text/plain", item.id);
        e.currentTarget.classList.add("dragging");
        onDragStart(item.id);
      }}
      onDragEnd={(e) => {
        e.currentTarget.classList.remove("dragging");
        onDragEnd();
      }}
      onClick={(e) => {
        e.stopPropagation();
        onSelect(item.id, e.currentTarget);
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          e.stopPropagation();
          onSelect(item.id, e.currentTarget);
        }
      }}
    >
      {item.img ? (
        <>
          <img src={item.img} alt="" loading="lazy" />
          <div className="t">{item.title}</div>
        </>
      ) : (
        <div className="noimg">{item.title}</div>
      )}
      {item.status === "Watching" && <span className="badge">Watching</span>}
      {showScore && item.score > 0 && <span className="score">{item.score}</span>}
    </div>
  );
}

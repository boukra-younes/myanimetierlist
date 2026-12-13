import CoverFace from "./CoverFace.jsx";

export default function AnimeCard({ item, selected, locked, dropBefore, showScore, onSelect, onDragStart, onDragEnd }) {
  return (
    <div
      className={"card" + (selected ? " sel" : "") + (dropBefore ? " drop-before" : "")}
      data-id={item.id}
      draggable={!locked}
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
      <CoverFace img={item.img} title={item.title} />
      {(item.status === "Watching" || item.status === "Plan to Watch") && <span className="badge">{item.status}</span>}
      {showScore && item.score > 0 && <span className="score">{item.score}</span>}
    </div>
  );
}

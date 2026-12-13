import CoverFace from "./CoverFace.jsx";

/** A cover that opens the information panel, with a text column beside it. */
export default function MediaCard({ cover, title, onOpen, children }) {
  return (
    <li className="media-card">
      <button type="button" className="card media-cover" onClick={onOpen} aria-label={`Details for ${title}`}>
        <CoverFace img={cover} title={title} showTitle={false} />
      </button>
      <div className="media-body">
        <h3>{title}</h3>
        {children}
      </div>
    </li>
  );
}

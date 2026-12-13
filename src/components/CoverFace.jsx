import { useState } from "react";

/** Artwork with a title overlay; falls back to a plain titled tile when there is no image or it won't load. */
export default function CoverFace({ img, title, showTitle = true, ...imgProps }) {
  const [failed, setFailed] = useState(null); // the url that failed, so a new url gets another try
  if (!img || failed === img) return <div className="noimg">{title}</div>;
  return (
    <>
      <img src={img} alt="" loading="lazy" onError={() => setFailed(img)} {...imgProps} />
      {showTitle && <div className="t">{title}</div>}
    </>
  );
}

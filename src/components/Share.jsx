// The Share page (/share): the tier list as a picture, or (/share/link) at a link anyone can open.
import DetailPage from './DetailPage.jsx';
import ShareImage from './ShareImage.jsx';
import ShareLink from './ShareLink.jsx';

const WAYS = [['image', 'Image'], ['link', 'Link']];

export default function Share({ tab, onTab, list, user, onSignIn, notify, onClose }) {
  const way = tab === 'link' ? 'link' : 'image';
  return (
    <DetailPage title="Share" named onBack={onClose} className="mx-auto w-full max-w-[720px]">
      <div className="row">
        <span className="segmented" role="group" aria-label="Share as">
          {WAYS.map(([key, text]) => <button key={key} aria-pressed={way === key} onClick={() => { if (key !== way) onTab(key === 'image' ? null : key); }}>{text}</button>)}
        </span>
      </div>
      {!Object.keys(list.items).length ? <p className="panel">Nothing to share yet. Import anime in the Editor.</p>
        : way === 'link' ? <ShareLink page list={list} user={user} onSignIn={onSignIn} notify={notify} />
          : <ShareImage page list={list} notify={notify} />}
    </DetailPage>
  );
}

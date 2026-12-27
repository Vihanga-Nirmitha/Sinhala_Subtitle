"use client";

import { track } from "@vercel/analytics";
import AdSteps from "@/components/AdSteps";
import DownloadButton from "@/components/DownloadButton";

/** The download page's ad steps, then the download button. */
export default function UnlockDownload({ id, fileName }: { id: string; fileName: string }) {
  return (
    <>
      <AdSteps
        easy
        event="download_step"
        lockedLabel="බාගත කරන්න"
        intro={(steps) => (
          <>
            මෙම වෙබ් අඩවිය නොමිලේ පවත්වාගෙන යන්නේ දැන්වීම් වලිනි. {steps === 1 ? "දැන්වීමක්" : "දැන්වීම් දෙකක්"} විවෘත කළ පසු
            බාගත කිරීමේ බොත්තම සක්‍රීය වේ. දැන්වීම් නව ටැබ් එකක විවෘත වේ; මෙම පිටුව වසා නොදමන්න.
          </>
        )}
      >
        <div className="flex flex-col" onClick={() => track("download_click")}>
          <DownloadButton id={id} fileName={fileName} />
        </div>
      </AdSteps>
      <noscript>
        <a href={`/download/${id}`} rel="nofollow" className="text-brand underline">බාගත කරන්න / Download</a>
      </noscript>
    </>
  );
}

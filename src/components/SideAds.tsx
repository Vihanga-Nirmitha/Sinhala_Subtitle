import AdSlot from "./AdSlot";
import { BANNER_160 } from "@/lib/ads";

/**
 * Tall banners in the empty space left and right of the page, staying in view while scrolling. Only on
 * screens with room beside the 1280px content (1640px and wider, and tall enough for the whole ad);
 * elsewhere they are display:none, so AdSlot never loads them.
 * On 18+ pages, render this inside AgeGate so the ads wait for the age check.
 */
export default function SideAds() {
  if (!BANNER_160.key) return null;
  const rail = "fixed top-28 hidden w-40 [@media(min-width:1640px)_and_(min-height:740px)]:block";
  return (
    <>
      <div className={`${rail} left-1`}>
        <AdSlot kind="rail" bare />
      </div>
      <div className={`${rail} right-1`}>
        <AdSlot kind="rail" bare />
      </div>
    </>
  );
}

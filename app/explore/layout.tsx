import { TrackView } from "@/components/track-view";

/** Every Explore page counts as opening Explore (once per session; see logView). */
export default function ExploreLayout({ children }: LayoutProps<"/explore">) {
  return (
    <>
      {children}
      <TrackView name="explore_open" />
    </>
  );
}

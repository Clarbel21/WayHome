// A hardware session may hold advancement until the current display is acknowledged.
let guard: () => boolean = () => true;
export function setPresentationGuard(next: () => boolean) {
  guard = next;
  return () => {
    guard = () => true;
  };
}
export const canAdvancePresentation = () => guard();

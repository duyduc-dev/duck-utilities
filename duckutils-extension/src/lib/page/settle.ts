// Waiting for a page to stop changing.

// Resolves once the page has been quiet (no DOM changes) for QUIET ms, or after CAP ms. SPAs such as
// LinkedIn keep rendering after "load", so list/read/click wait for this before touching the page.
export const settleScript = (quiet: number, cap: number) => `new Promise((resolve) => {
  let timer;
  const finish = () => { observer.disconnect(); clearTimeout(timer); clearTimeout(hard); resolve(true); };
  const observer = new MutationObserver(() => { clearTimeout(timer); timer = setTimeout(finish, ${quiet}); });
  const start = () => {
    observer.observe(document, { subtree: true, childList: true, attributes: true, characterData: true });
    timer = setTimeout(finish, ${quiet});
  };
  const hard = setTimeout(finish, ${cap});
  if (document.readyState === "complete") start();
  else addEventListener("load", start, { once: true });
})`;

export const pageSettle = (quiet: number, cap: number) =>
  new Promise<void>((resolve) => {
    let timer: ReturnType<typeof setTimeout>;
    const finish = () => {
      observer.disconnect();
      clearTimeout(timer);
      clearTimeout(hard);
      resolve();
    };
    const observer = new MutationObserver(() => {
      clearTimeout(timer);
      timer = setTimeout(finish, quiet);
    });
    const hard = setTimeout(finish, cap);
    observer.observe(document, { subtree: true, childList: true, attributes: true, characterData: true });
    timer = setTimeout(finish, quiet);
  });

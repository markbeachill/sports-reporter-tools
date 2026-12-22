// Copy buttons on the tools page: fetch the prompt and put it on the clipboard.
for (const button of document.querySelectorAll("[data-copy]")) {
  button.addEventListener("click", async () => {
    const status = button.parentElement.querySelector("[role=status]");
    try {
      const reply = await fetch(button.dataset.copy);
      if (!reply.ok) throw Error(reply.status);
      await navigator.clipboard.writeText(await reply.text());
      status.textContent = "Copied. Paste it into a new AI chat.";
    } catch {
      status.textContent = "Couldn't copy it here. Use the download instead.";
    }
  });
}

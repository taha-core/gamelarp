/** Gives a file field a picture that is drawn on the spot, as if it had been picked from the disk. */
export const pick = (tab, label, width, height, color) =>
  tab.eval(
    async (label, width, height, color) => {
      const canvas = document.createElement("canvas");
      Object.assign(canvas, { width, height });
      const pen = canvas.getContext("2d");
      pen.fillStyle = color;
      pen.fillRect(0, 0, width, height);
      const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
      const files = new DataTransfer();
      files.items.add(new File([blob], "picture.png", { type: "image/png" }));
      const input = document.querySelector(`input[type="file"][aria-label="${label}"]`);
      input.files = files.files;
      input.dispatchEvent(new Event("change", { bubbles: true }));
    },
    label,
    width,
    height,
    color,
  );

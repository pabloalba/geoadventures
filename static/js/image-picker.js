// Image picker: shows the chosen photo and shrinks it before it is uploaded. Phone photos
// are often 5-10 MB; resized to MAX_SIDE they are a few hundred KB, which matters on mobile
// data. Re-encoding also drops the photo's metadata (EXIF), including its GPS position.
// If anything fails, the original file is uploaded as is.
// The server also limits stored images to this size (IMAGE_MAX_SIDE in adventures/models.py).
const MAX_SIDE = 1600;
const QUALITY = 0.85;
// Smaller photos are uploaded as they are: they are already light, and the server converts
// any image that is not a JPEG within its size limit.
const MAX_UNTOUCHED_BYTES = 1024 * 1024;

async function shrink(file) {
  const image = new Image();
  image.src = URL.createObjectURL(file);
  try {
    // Browsers apply the photo's EXIF rotation when decoding, so the canvas gets it upright.
    await image.decode();
    const scale = Math.min(1, MAX_SIDE / Math.max(image.naturalWidth, image.naturalHeight));
    if (scale === 1 && file.size <= MAX_UNTOUCHED_BYTES) return file;

    const canvas = document.createElement("canvas");
    canvas.width = Math.round(image.naturalWidth * scale);
    canvas.height = Math.round(image.naturalHeight * scale);
    const context = canvas.getContext("2d");
    // JPEG has no transparency: transparent areas become white, not black.
    context.fillStyle = "#fff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);

    const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", QUALITY));
    if (!blob || blob.size >= file.size) return file;
    const name = file.name.replace(/\.[^.]*$/, "") + ".jpg";
    return new File([blob], name, { type: "image/jpeg", lastModified: Date.now() });
  } finally {
    URL.revokeObjectURL(image.src);
  }
}

// The camera button's photo goes into the picker's input, which is the one the form sends.
document.addEventListener("change", (event) => {
  const camera = event.target;
  if (!camera.matches(".image-camera input[type=file]")) return;
  const input = camera.closest(".image-camera").previousElementSibling.querySelector("input");
  if (camera.files[0]) {
    input.files = camera.files;
    input.dispatchEvent(new Event("change", { bubbles: true }));
  }
});

// Photos being shrunk: the form's submit button stays disabled until all are done.
let shrinking = 0;

// Delegated, so pickers added to the page later (options of a challenge) work too.
document.addEventListener("change", async (event) => {
  const input = event.target;
  if (!input.matches(".image-picker input[type=file]")) return;
  const preview = input.closest(".image-picker").querySelector(".image-picker__preview");
  const submit = input.form.querySelector("[type=submit]");

  const original = input.files[0];
  if (!original) return;
  // Not sent until the shrunk photo has replaced the original.
  shrinking += 1;
  submit.disabled = true;
  let file = original;
  try {
    file = await shrink(original);
    if (file !== original) {
      const files = new DataTransfer();
      files.items.add(file);
      input.files = files.files;
    }
  } catch {
    file = original;
  } finally {
    shrinking -= 1;
    submit.disabled = shrinking > 0;
  }
  if (preview.src.startsWith("blob:")) URL.revokeObjectURL(preview.src);
  preview.src = URL.createObjectURL(file);
  preview.hidden = false;
});

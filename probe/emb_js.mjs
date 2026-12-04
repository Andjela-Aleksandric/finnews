import { pipeline } from "@huggingface/transformers";
import fs from "fs";
const SENT = ["Fed zadržao kamatne stope", "The Federal Reserve held interest rates steady", "Nvidia beats revenue estimates on AI chip demand",
  "Nvidia nadmašila procene prihoda", "Oil prices fall as OPEC+ raises output", "Recept za pitu od jabuka"];
for (const dtype of ["q8", "fp32"]) {
  const t = Date.now();
  const ex = await pipeline("feature-extraction", "Xenova/paraphrase-multilingual-MiniLM-L12-v2", { dtype });
  const out = await ex(SENT, { pooling: "mean", normalize: true });
  const js = out.tolist(), py = JSON.parse(fs.readFileSync("probe/py.json"));
  const cos = js.map((a, i) => a.reduce((s, x, j) => s + x * py[i][j], 0).toFixed(4));
  console.log(dtype, "load+embed ms", Date.now() - t, "cos(js,py):", cos.join(" "));
}

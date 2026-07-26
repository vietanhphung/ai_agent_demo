import "dotenv-defaults/config";
import { main, stopDummySite } from "../main";

(async () => {
  await main();
  await stopDummySite();
})();

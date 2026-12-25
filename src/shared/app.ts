/** The product name lives in package.json ("productName") and nowhere else. */
import { productName, version } from '../../package.json';

export const APP_NAME = productName;
export const APP_VERSION = version;
/** Never changes with the name, so settings and updates survive a rename. */
export const APP_ID = 'com.balarezostudio.clips';

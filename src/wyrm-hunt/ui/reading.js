/** So many characters a second a player reads who also has to find the thing on the board that the text is about. */
const READ_PER_SECOND = 17;
/** How many seconds the player needs to read `text`. */
export const readingTime = (text) => text.length / READ_PER_SECOND;

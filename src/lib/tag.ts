// The same rule as save_listing in the database, so a wrong tag is caught on the first step, not at publishing.
export const tagProblem = (tag: string, kind: 'account' | 'clan') =>
  /^[0289PYLQGRJCUV]{3,12}$/.test(tag.replace(/[\s#]/g, '').toUpperCase().replace(/O/g, '0'))
    ? null
    : `That is not a Clash of Clans tag. Copy it from the ${kind === 'clan' ? 'clan' : 'player'} profile in the game: a tag only uses 0 2 8 9 P Y L Q G R J C U V.`;

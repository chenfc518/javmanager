import mitt from 'mitt';

const emitter = mitt();

export const DATABASE_CLEARED = 'database_cleared';
export const SCAN_FINISHED = 'scan_finished';

export const UPDATE_PLAYLIST = 'update_playlist';
export const REMOVE_FAVORITE = 'removeFavorite';

export const add_download = 'add_download';
export const delete_download = 'delete_download';

export default emitter;
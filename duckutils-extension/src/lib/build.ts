// "run" executes JavaScript sent from the chat. The store build leaves it out, so that all the code of the
// published extension is in its package; unpacked and dev builds keep it.
export const CAN_RUN = !__STORE_BUILD__;

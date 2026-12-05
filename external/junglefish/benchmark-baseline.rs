// Copy the pinned upstream engine.rs alongside this adapter as misty-benchmark-core.rs.
#[path = "misty-benchmark-core.rs"] mod engine;
static mut BUFFER: [u8; 32768] = [0; 32768];
#[no_mangle] pub extern "C" fn input() -> *mut u8 { std::ptr::addr_of_mut!(BUFFER).cast() }
#[no_mangle] pub extern "C" fn search(size: usize, nodes: u32) -> u32 {
    let data = unsafe { std::slice::from_raw_parts(input(), size) };
    let mut lines = std::str::from_utf8(data).unwrap().lines();
    let position = engine::state_from_fen(lines.next().unwrap()).unwrap();
    let history: Vec<String> = lines.map(str::to_owned).collect();
    let (mv, _, stats) = engine::best_move_scored_stats(&position, None, None, nodes as u64, 0, &history, 80, true);
    unsafe { std::ptr::write_unaligned(input().cast::<u32>(), stats.nodes as u32) };
    u32::from(mv.0)*64 + u32::from(mv.1)
}

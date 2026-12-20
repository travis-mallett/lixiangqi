"""Ordered editorial plan. Each part fixes a number, length range and main-line predicate."""

from types import SimpleNamespace

from choices import append_maps
from inventory import (
    AN,
    CP,
    CR,
    DA,
    DC,
    DG,
    DH,
    DR,
    DT,
    EL,
    FORK,
    HC,
    HE,
    HI,
    IB,
    MO,
    OC,
    PC,
    RB,
    SA,
    SH,
    SM,
    SP,
    SWAP,
    TC,
    TH,
    WG,
)

plan = []


def add(theme, title, lesson, *parts, show=3, point=3, group=None):
    plan.append(
        SimpleNamespace(
            no=len(plan) + 1,
            t=theme,
            title=title,
            lesson=lesson,
            parts=parts,
            show=show,
            point=point,
            group=group,
        )
    )


def take(count, lengths, test=lambda p: True):
    return count, ([lengths] if isinstance(lengths, int) else list(lengths)), test


def roles(count, pieces, test=lambda p: True):
    return take(count, len(pieces), lambda p: p.pieces == pieces and test(p))


def recap(title, lesson, group, depth):
    add("recall", title, lesson, show=0, point=0, group=(group, depth))


def safe_pair(p):
    return p.same and p.strict


add(
    DC,
    "One screen, two cannons",
    "A cannon gives check across exactly one piece. Put both cannons in line with the general. The nearer cannon is the screen.",
    roles(
        18,
        "C",
        lambda p: (
            p.axis == "file" and p.job == "rear" and p.victims == "-" and not p.incheck
        ),
    ),
    roles(
        18,
        "C",
        lambda p: (
            p.axis == "file"
            and p.job == "screen"
            and p.victims == "-"
            and not p.incheck
        ),
    ),
    roles(9, "C", lambda p: p.axis == "rank" and p.victims == "-" and not p.incheck),
    show=6,
    point=6,
)
add(
    DC,
    "A stop along the way",
    "Plan two moves for the same cannon. Its first stop can be quiet. After the reply, bring it into line with its partner.",
    roles(36, "CC", lambda p: safe_pair(p) and not p.checks[0]),
    show=6,
    point=6,
)
add(
    WG,
    "An empty square the general cannot use",
    "Trace the file in front of your general. The other general cannot step onto that line if the two would face each other. Let a chariot finish.",
    roles(39, "R", lambda p: not p.incheck),
    show=6,
    point=6,
)
add(
    WG,
    "Take the blocker",
    "Check with a chariot. There is only one legal reply in each new example. Use the same chariot to take the piece that comes between.",
    roles(
        33, "RR", lambda p: p.block and p.checks[0] and safe_pair(p) and p.branches == 1
    ),
    show=6,
    point=6,
)
add(
    DC,
    "Sideways lines",
    "Now scan across the palace as well as along the files. Decide which cannon belongs nearer the general.",
    roles(18, "C", lambda p: p.axis == "rank" and p.job == "rear"),
    roles(18, "C", lambda p: p.axis == "rank" and p.job == "screen"),
)
add(
    WG,
    "Different pieces, same closed door",
    "Let your general guard an empty square. A cannon or a horse can cover the rest.",
    roles(15, "C"),
    roles(18, "N"),
)
add(
    DC,
    "Change cannons",
    "Move one cannon, watch the reply and finish with its partner. Track which cannon will give the final check.",
    roles(24, "CC", lambda p: not p.same and p.checks[0]),
    roles(9, "CC", lambda p: not p.same and not p.checks[0]),
)
add(
    WG,
    "Read the reply",
    "Follow the reply before deciding which line to attack. Will you use the same piece again or ask another to help?",
    roles(15, "RR", lambda p: p.same),
    take(15, 2, lambda p: p.pieces != "RR"),
)
add(
    DC,
    "Help from a chariot",
    "A chariot can change the position before a cannon lines up. Where can the general go after the first check?",
    roles(27, "RC", lambda p: p.forced and p.checks[0]),
    roles(6, "RC", lambda p: not p.forced),
)
recap(
    "Which line matters?",
    "Start with an exit. Decide whether your general or a cannon can help close it.",
    [DC, WG],
    2,
)
add(
    DR,
    "Two straight lines",
    "One chariot cuts off an escape. Its partner checks on a line beside it. Try the empty squares first.",
    roles(33, "R", lambda p: p.victims == "-" and not p.incheck),
    show=6,
    point=6,
)
add(
    DR,
    "An occupied landing",
    "A chariot can take a defender and check in one move. Look at the next line before you capture.",
    roles(30, "R", lambda p: p.victims != "-"),
)
add(
    DR,
    "Keep the other chariot still",
    "Leave one chariot on guard. Use the same chariot again when a defender steps into the way.",
    roles(27, "RR", lambda p: p.block and p.checks[0]),
)
add(
    DR,
    "Take turns",
    "Move a chariot to give or uncover check. Follow the only reply, then move its partner.",
    roles(
        33,
        "RR",
        lambda p: not p.same and p.forced and p.checks[0] and p.victims == "--",
    ),
)
add(
    DR,
    "Turn and take",
    "Alternate chariots again. This time a capture can open the next line.",
    roles(33, "RR", lambda p: not p.same and p.forced and "-" * 2 != p.victims),
)
add(
    DR,
    "Which chariot next?",
    "Before the second check, decide which chariot should stay behind to guard the escape.",
    roles(30, "RR", lambda p: not p.same),
    show=0,
    point=3,
)
add(
    DC,
    "A piece steps out",
    "Sometimes both cannons are already lined up. Move an extra piece away. Later, try a horse move before a cannon move.",
    take(6, 1, lambda p: p.job == "uncover"),
    roles(15, "NC"),
)
add(
    WG,
    "Make room on the file",
    "Find a way to keep your general’s view clear while another piece attacks. Start by checking the squares beside the enemy general.",
    roles(12, "N"),
    take(18, 2, lambda p: not p.same),
)
add(
    DR,
    "A third check",
    "Look one move farther with the two chariots. Follow one forced reply at a time.",
    roles(30, "RRR", lambda p: p.forced and all(p.checks)),
    show=6,
)
add(
    DR,
    "A longer staircase",
    "Decide when to change chariots. The next check should leave the partner on a useful line.",
    roles(30, "RRR", lambda p: not p.same),
)
add(
    DC,
    "Three moves to line up",
    "Picture the final line first. Work back to the check or capture that makes space for it.",
    take(30, 3, lambda p: p.pieces.endswith("C") and p.checks[0]),
)
add(
    WG,
    "The last open side",
    "Watch both generals through three moves. Check which empty square will be forbidden at the end.",
    take(27, 3),
)
recap(
    "Room to turn",
    "Count the open lines before choosing a check. Look again after a defender moves.",
    [DR, DC, WG],
    3,
)
add(
    TC,
    "Just in front of the back rank",
    "The line one step from the back of the palace is called the throat rank. Look for a chariot that can break in there.",
    roles(21, "RR"),
    show=6,
    point=3,
)
add(
    SM,
    "No room to move",
    "Look at the general’s own pieces. They can fill its escape squares and even give your cannon a screen.",
    roles(33, "C", lambda p: p.victims == "-"),
    show=6,
    point=6,
)
add(
    SM,
    "Count the screens",
    "Count exactly one screen on the checking line. Which defenders would have to move for the general to get away?",
    roles(30, "C"),
)
add(
    SM,
    "Prepare the screen",
    "Try a two-move finish. Let a chariot or horse disturb the defense before the cannon checks.",
    roles(15, "RC"),
    roles(15, "NC"),
)
add(
    SM,
    "Two cannon moves",
    "Follow the cannon moves. Is a defender helping the attack by standing in the way?",
    roles(27, "CC"),
)
add(
    SM,
    "Keep the palace crowded",
    "Look ahead one extra turn. Keep the escape squares occupied while you set up a cannon check.",
    take(27, 3),
)
recap(
    "A useful obstacle",
    "Which piece would the defender most like to move? Consider both a check and a way to hold that piece still.",
    [SM, DC, TC, DR],
    3,
)
add(
    IB,
    "Two pieces on one file",
    "Your central cannon can hold two defenders in place. If one moves away, the other may become the screen. Bring in the chariot.",
    roles(33, "R", lambda p: p.victims == "-"),
    show=6,
    point=6,
)
add(
    IB,
    "Can the advisor take it?",
    "Trace the central file before capturing an advisor. Test which defender can legally answer the chariot.",
    roles(30, "R", lambda p: p.victims == "A"),
)
add(
    IB,
    "An elephant in the way",
    "What changes if the chariot takes an elephant? Recount the pieces between cannon and general.",
    roles(30, "R", lambda p: p.victims == "B"),
)
add(
    IB,
    "Put the chariot back to work",
    "Check with the chariot, then capture the only blocker. Keep the central cannon in mind.",
    roles(33, "RR", lambda p: p.block and p.checks[0]),
)
add(
    IB,
    "Another attacker prepares the way",
    "A cannon or a horse can set up the chariot’s arrival. Look at the central file after the reply.",
    roles(12, "CR"),
    roles(18, "NR"),
)
add(
    IB,
    "Hold the middle",
    "Try three moves. Watch for a defender moving off the middle file or a new one stepping in.",
    take(30, 3),
)
add(
    IB,
    "Find the pin for yourself",
    "Which pieces in the palace have fewer choices than they seem to have?",
    take(27, [2, 3]),
    show=0,
    point=0,
)
add(
    DA,
    "Either side of the advisor",
    "Trace the row through the central advisor. Imagine a chariot on each side before deciding how to take the advisor.",
    take(9, [1, 2, 3]),
    show=3,
    point=3,
)
add(
    DA,
    "Build the pair",
    "Find the chariots’ posts. A quiet move can help bring the pair together or prepare the attack on the advisor.",
    take(6, [4, 5]),
    show=3,
    point=2,
)
add(
    CR,
    "Close enough to touch",
    "An attacker can stand right in front of the general if taking it fails. Look for the cannon that makes this possible.",
    take(12, [1, 2]),
    show=6,
    point=3,
)
add(
    CR,
    "What protects the crown?",
    "Test the general’s capture and the advisor’s capture separately. Count the screens that each would leave.",
    take(9, [2, 3]),
)
add(
    CR,
    "Prepare a close check",
    "Make a safe landing square beside the general. Keep an eye on the defender that could take the checking piece.",
    take(9, [4, 5]),
)
add(
    HE,
    "Across and down",
    "Look for two cannon lines at right angles. See which defenders can still move before bringing in the chariot.",
    take(21, [1, 2]),
    show=6,
)
add(
    HE,
    "Complete the right angle",
    "Look for both cannon lines. If they are ready, find the piece that can make use of them.",
    take(15, [2, 3, 4]),
)
add(
    DT,
    "Twice on one square",
    "Look for a square both cannons can reach in turn. What will be left there after the first cannon is taken?",
    take(15, 2),
    show=3,
)
recap(
    "Who supplies the screen?",
    "Look first for a cannon line. If you find one, count the screens. What could a capture change?",
    [IB, DC, SM, HE, DT, CR, DA],
    3,
)
add(
    SA,
    "One attack beside another",
    "Picture a pair of cannons in line. The chariot can guard the next line or give the check itself.",
    take(18, [2, 3]),
    show=6,
)
add(
    SA,
    "Check from two directions",
    "Look for the moment when the chariot and the cannons can exchange jobs. What keeps the general from stepping back?",
    take(21, [3, 4]),
)
add(
    SA,
    "Bring three pieces together",
    "Picture neighboring lines for the chariot and the pair of cannons. Work back to the first useful move.",
    take(21, [4, 5]),
)
recap(
    "One more reply",
    "Plan a short forcing sequence. If a piece blocks the way, decide whether to take it or change direction.",
    [DC, WG, DR, SM, IB, SA],
    4,
)
add(
    CP,
    "The center of the palace",
    "A soldier across the river can move sideways. Picture it on the center point of the palace. Which step does it take away?",
    take(21, [1, 2]),
    show=6,
    point=6,
)
add(
    CP,
    "Get the soldier there",
    "Start with a soldier. Decide whether to move it again or bring in a second piece.",
    take(15, [2, 3], lambda p: p.pieces.startswith("P")),
)
add(
    CP,
    "One small guard",
    "Watch the soldier while the other pieces move. Test the general’s two exits from the corner.",
    take(24, [3, 4]),
)
add(
    CP,
    "Who guards the corner?",
    "Picture the corner and the center together. Which piece can give the check while a soldier guards the way out?",
    take(24, 4),
)
add(
    DG,
    "Two soldiers at the door",
    "Two soldiers can approach an advisor from opposite sides. Look for the one that can take it while its partner helps.",
    take(6, [1, 2, 3, 4]),
    show=3,
    point=2,
)
add(
    TH,
    "Three attackers",
    "Count the advanced soldiers as well as the chariots. Find three attackers that can limit an advisor, give check and guard an exit.",
    take(21, [2, 3]),
    show=6,
)
add(
    TH,
    "A soldier does a chariot’s job",
    "An advanced soldier can attack sideways like a chariot at close range. What can it do before the last check?",
    take(21, [3, 4]),
)
add(
    TH,
    "Divide the work",
    "Follow the advisor as well as the general. Decide which attacker needs to stay on guard.",
    take(21, [4, 5]),
)
recap(
    "Small steps, long lines",
    "Look beyond the nearest check. A piece only one step away can be as useful as a distant attacker.",
    [CP, DG, TH, WG, DR, IB],
    4,
)

add(
    EL,
    "A turn at the elbow",
    "A horse goes one step straight, then one step diagonally outward. The first step must be clear. Find a horse move that gives or uncovers check.",
    roles(33, "N", lambda p: p.victims == "-" and not p.incheck),
    show=6,
    point=6,
)
add(
    EL,
    "Keep the first step clear",
    "Test the horse’s first step before you look at its landing square. Now try a busier palace.",
    roles(30, "N", lambda p: p.units >= 18),
)
add(
    EL,
    "The horse stands guard",
    "Leave the horse in place and look for a chariot move. Which square can the horse reach?",
    roles(30, "R"),
)
add(
    EL,
    "Horse first, chariot next",
    "Use a horse, follow the only reply, then try a chariot check.",
    roles(30, "NR", lambda p: p.forced and p.checks[0]),
)
add(
    EL,
    "Chariot first, horse next",
    "Reverse the order. What changes if the general has to answer a chariot before the horse comes in?",
    roles(27, "RN"),
)
add(
    EL,
    "Two trips by chariot",
    "Can you use the same chariot again while the horse guards the side?",
    roles(27, "RR", lambda p: p.same and p.forced),
)
add(
    EL,
    "From a jump to a line",
    "Look three moves ahead. Start with a horse and follow it with two chariot moves.",
    roles(30, "NRR", lambda p: p.forced),
)
add(
    EL,
    "Where is the elbow?",
    "Look for the horse’s useful square. Decide how to reach the finish from here.",
    take(27, [2, 3]),
    show=0,
    point=0,
)
add(
    PC,
    "The front corner",
    "Find the two palace corners nearer the river. Test a horse move to a corner and trace the squares it attacks.",
    roles(33, "N", lambda p: p.victims == "-" and OC not in p.tags),
    show=6,
    point=6,
)
add(
    PC,
    "Look through the corner",
    "A piece beside a horse can block its attack. Trace the first step again after the horse lands.",
    roles(30, "N", lambda p: OC not in p.tags),
)
add(
    PC,
    "Keep the corner horse",
    "Try moving another piece. Trace the horse’s attacks from the corner after the move.",
    take(27, 1, lambda p: p.pieces != "N" and OC not in p.tags),
)
add(
    PC,
    "A horse check first",
    "Start with the horse and look for the chariot after the reply. Which file is open?",
    roles(30, "NR", lambda p: p.forced and OC not in p.tags),
)
add(
    PC,
    "Leave the jump until last",
    "First make space for the horse. Consider what will happen to the defender near the corner.",
    take(24, 2, lambda p: p.pieces in ["RN", "CN"] and OC not in p.tags),
)
add(
    PC,
    "Add a second chariot move",
    "After the horse moves, plan two chariot moves. Watch which exit the horse still controls.",
    roles(24, "NRR", lambda p: OC not in p.tags),
)
add(
    PC,
    "Choose a route to the corner",
    "Work back from the horse’s useful square. Which check makes the route possible?",
    take(24, 3, lambda p: OC not in p.tags),
    show=0,
    point=3,
)
recap(
    "Two posts for a horse",
    "Picture the horse’s attacks from two different squares before choosing a move.",
    [EL, PC, DR, DC],
    3,
)
add(
    OC,
    "Opposite corners",
    "Draw an imaginary diagonal from the general’s corner to the opposite corner. A horse there can take away an exit.",
    take(21, 1),
    show=6,
)
add(
    OC,
    "Make the diagonal",
    "First move a horse. Then look at the squares beside the general, one at a time.",
    take(24, 2, lambda p: p.pieces.startswith("N")),
)
add(
    OC,
    "Which exit is still open?",
    "Consider what could block the horse’s first step. Keep an escape covered while a second attacker comes in.",
    take(24, [2, 3]),
)
add(
    OC,
    "Hold a corner over time",
    "Find the general’s final corner. Look across the palace for the horse that helps keep it there.",
    take(24, [3, 4]),
)
add(
    AN,
    "Just outside the palace",
    "A horse can guard the palace from outside. Test its paths to the center and the back row. Is either one blocked?",
    roles(30, "R"),
    show=6,
    point=6,
)
add(
    AN,
    "Check both paths",
    "Which horse should move? Trace each path toward the palace and make sure the first step is clear.",
    roles(24, "N"),
)
add(
    AN,
    "Another piece gives check",
    "Leave the horse in place. Try a move that gives check directly or uncovers an attack.",
    take(27, 1, lambda p: p.pieces != "N"),
)
add(
    AN,
    "A pair of chariot moves",
    "Keep the horse’s attacks in mind while you find a second chariot move.",
    roles(27, "RR", lambda p: p.forced),
)
add(
    AN,
    "Horse before the finish",
    "Make the horse useful first. After the reply, look for a straight line into the palace.",
    take(27, 2, lambda p: p.pieces in ["NR", "NC"]),
)
add(
    AN,
    "Three moves around the edge",
    "Before playing a check, see where it would send the general. Is the waiting horse still useful?",
    take(27, 3),
)
add(
    AN,
    "Work back from the post",
    "Find the best post for a horse. Which piece should move first?",
    take(24, [3, 4]),
    show=0,
    point=3,
)
add(
    HI,
    "One rank farther out",
    "Look for a horse farther from the back rank. The general may need to come forward before you can use that horse.",
    roles(24, "R"),
    show=6,
)
add(
    HI,
    "The high post",
    "Try a horse move from farther away. Which part of the palace can the horse reach from there?",
    roles(18, "N"),
)
add(
    HI,
    "Watch the forward step",
    "Start with the horse. Trace the general’s possible steps after the move, then look for a checking line.",
    roles(21, "NR"),
)
add(
    HI,
    "Change the checking line",
    "Look for two chariot moves. Check where the horse will matter after the reply.",
    roles(21, "RR"),
)
add(
    HI,
    "Near post or far post?",
    "Plan three moves without losing track of the horse’s first step.",
    take(24, 3),
)
recap(
    "Where can the horse help?",
    "If a horse can help, find the square it takes away. Look for another way to cover it when the horse is missing.",
    [AN, HI, PC, EL, OC],
    3,
)
add(
    HC,
    "A horse for a screen",
    "A horse can be the cannon’s only screen and guard an exit at the same time. Try moving the horse into line.",
    roles(30, "N"),
    show=6,
    point=6,
)
add(
    HC,
    "The cannon arrives",
    "This time look for the cannon move. Check where the horse could jump if the general tried to escape.",
    roles(27, "C"),
)
add(
    HC,
    "Make the screen first",
    "Use the horse, follow the only reply and bring the cannon into line.",
    roles(30, "NC", lambda p: p.forced),
)
add(
    HC,
    "Two jobs at once",
    "A cannon checks over the horse. The horse must still be able to stop an escape. Look for both jobs.",
    roles(27, "NC", lambda p: p.units >= 18),
)
add(
    HC,
    "Finish with a jump",
    "Which last horse move leaves exactly one screen in the line of check?",
    take(24, 2, lambda p: p.pieces.endswith("N")),
)
add(
    HC,
    "Set up the partnership",
    "Picture the horse between the cannon and the general. Work back one move at a time.",
    take(24, 3),
)
add(
    DH,
    "Two different jumps",
    "One horse can guard a square while the other checks. Trace each horse’s first step separately.",
    roles(27, "N", lambda p: p.victims == "-"),
    show=6,
)
add(
    DH,
    "Which horse is free?",
    "Imagine one horse moving away. Where could the general go then?",
    roles(21, "N"),
)
add(
    DH,
    "A pair of horse moves",
    "Watch the legs of both horses as you choose the first jump. Look again after the reply.",
    roles(24, "NN"),
)
add(
    DH,
    "Something else moves first",
    "Try a different piece before the final horse move. Decide what needs to change for the jump to work.",
    take(15, 2, lambda p: p.pieces.endswith("N") and not p.pieces.startswith("N")),
)
add(
    DH,
    "Keep two routes open",
    "Plan three moves. Trace both horses’ attacks again whenever a nearby square changes hands.",
    take(21, 3),
)
recap(
    "Count the safe steps",
    "Check each possible escape before you play. Some attackers help without moving.",
    [DH, HC, EL, PC, AN, HI, OC],
    4,
)
add(
    SH,
    "A win without check",
    "In xiangqi, a player with no legal move loses even when the general is safe. This is stalemate. Check every remaining piece on the other side.",
    take(6, [1, 2, 4, 5]),
    show=3,
    point=2,
)
add(
    SP,
    "Free the horse’s leg",
    "A chariot can stand on a horse’s first step. Look for a chariot move that opens the horse’s attack.",
    roles(2, "R"),
    roles(7, "RR", lambda p: p.same),
    show=3,
)
add(
    SP,
    "Block and release",
    "Trace the horse’s leg before and after each chariot move. Which move gives the horse a clear path?",
    take(9, [2, 3]),
)
add(
    SP,
    "Time the discovery",
    "Keep the horse ready while you arrange the other pieces. Let the chariot leave the horse’s leg at the right moment.",
    take(9, [3, 4, 5]),
)
recap(
    "A quiet last move",
    "Test whether every defender can move. A win may come with check or without it.",
    [SP, SH, WG, DH, HC, OC],
    5,
)
add(
    RB,
    "Follow one soldier home",
    "Track the same soldier through the last three checks. Watch the general return to its home point. Find the other pieces that keep the soldier safe.",
    take(4, [3, 5, 9]),
    show=2,
    point=2,
)
recap(
    "The route back",
    "Look for a way to guide the general toward a square your pieces already cover.",
    [CP, TH, DG, DR, IB, AN, WG],
    5,
)
add(
    MO,
    "Behind the general",
    "Look behind the general for a cannon and watch the defending chariot. The final line can take several moves to open.",
    take(2, [5, 7]),
    show=1,
    point=1,
)
recap(
    "Open files and hidden checks",
    "Follow a line across the board. What happens if the first piece on it moves?",
    [WG, DC, SA, IB, DR, SP, HC],
    5,
)
add(
    FORK,
    "Two threats",
    "Some puzzles ask you to win material. Attack two targets at once. After the reply, take what the defender could not save.",
    take(27, 2),
    show=6,
    point=6,
)
add(
    FORK,
    "Check and attack",
    "Look for a check that attacks a second target. After the general is safe, what can you take?",
    take(24, 2, lambda p: p.checks[0]),
)
add(
    FORK,
    "Prepare a fork",
    "You may need to draw a target closer before one move can attack two pieces.",
    take(24, 3),
)
add(
    SWAP,
    "Count after the trade",
    "A capture can invite a capture in return. Play the exchange out in your head and compare the pieces each side gives up.",
    take(27, 2),
    show=6,
    point=6,
)
add(
    SWAP,
    "Look past the recapture",
    "A piece you give up can lead to a bigger gain. Follow the replies before you count.",
    take(24, 3),
)
recap(
    "A mate or a gain?",
    "Check for a win against the general first. If the palace is safe, look for loose pieces.",
    [FORK, SWAP, DC, WG, IB, EL, DR],
    3,
)
# Each row below specifies the mix of solver lengths 1 through 6. Tactics are included.
# The final group uses a fixed sample of the full catalogue with no named-pattern quotas.
for title, counts, tactics, weight in [
    ("A fresh look", [24, 15, 6, 0, 0, 0], 5, 25),
    ("The first reply", [21, 18, 6, 0, 0, 0], 5, 30),
    ("A change of plan", [18, 18, 9, 0, 0, 0], 5, 35),
    ("Familiar shapes", [18, 16, 9, 2, 0, 0], 4, 40),
    ("A little farther", [16, 17, 9, 3, 0, 0], 4, 45),
    ("Out of order", [15, 16, 10, 4, 0, 0], 4, 50),
    ("The other side", [14, 15, 11, 5, 0, 0], 3, 55),
    ("A closer look", [13, 15, 11, 6, 0, 0], 3, 60),
    ("At your own pace", [13, 14, 11, 6, 1, 0], 3, 65),
    ("One more look", [12, 14, 11, 6, 2, 0], 3, 70),
    ("Near and far", [12, 13, 11, 7, 2, 0], 2, 75),
    ("New company", [12, 12, 11, 7, 3, 0], 2, 80),
    ("All around the board", [11, 12, 10, 8, 3, 1], 2, 85),
    ("An open question", [11, 11, 10, 8, 4, 1], 2, 90),
    ("From real games", [10, 11, 10, 9, 4, 1], 1, 95),
    ("No signposts", [10, 10, 10, 9, 4, 2], 1, 100),
    ("Choose your plan", [10, 10, 9, 9, 5, 2], 1, 100),
    ("Across the river", [10, 9, 9, 9, 5, 3], 1, 100),
    ("Your own way", [10, 9, 9, 8, 6, 3], 1, 100),
    ("Open play", [10, 9, 8, 9, 6, 3], 1, 100),
]:
    assert sum(counts) == 45
    add("mix", title, None, show=0, point=0, group=(counts, tactics, weight))


append_maps(add)

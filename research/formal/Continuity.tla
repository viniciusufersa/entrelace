------------------------- MODULE Continuity -------------------------
EXTENDS Naturals
CONSTANT N
VARIABLES vault, marker, relay, witness, pinned, tip, valid, revoked, phase
vars == <<vault,marker,relay,witness,pinned,tip,valid,revoked,phase>>
Init == /\ vault = 0 /\ marker = 0 /\ relay = 0 /\ witness = 0
        /\ pinned = 1 /\ tip = 1 /\ valid = TRUE /\ revoked = FALSE /\ phase = "check"
Consistent == vault = marker /\ relay = witness /\ vault = relay
              /\ tip >= pinned /\ valid /\ ~revoked
Validate == /\ phase = "check"
            /\ phase' = IF Consistent THEN "ready" ELSE "blocked"
            /\ pinned' = IF Consistent THEN tip ELSE pinned
            /\ UNCHANGED <<vault,marker,relay,witness,tip,valid,revoked>>
Advance == /\ phase = "ready" /\ vault < N
           /\ vault' = vault + 1 /\ marker' = vault + 1
           /\ relay' = relay + 1 /\ witness' = relay + 1
           /\ phase' = "check" /\ UNCHANGED <<pinned,tip,valid,revoked>>
Change == /\ phase # "blocked" /\ phase' = "check"
          /\ UNCHANGED <<marker,witness,pinned>>
          /\ \/ /\ vault > 0 /\ vault' = vault - 1
                /\ UNCHANGED <<relay,tip,valid,revoked>>
             \/ /\ relay > 0 /\ relay' = relay - 1
                /\ UNCHANGED <<vault,tip,valid,revoked>>
             \/ /\ tip < N /\ tip' = tip + 1
                /\ UNCHANGED <<vault,relay,valid,revoked>>
             \/ /\ tip > 1 /\ tip' = tip - 1
                /\ UNCHANGED <<vault,relay,valid,revoked>>
             \/ /\ valid' = FALSE /\ UNCHANGED <<vault,relay,tip,revoked>>
             \/ /\ revoked' = TRUE /\ UNCHANGED <<vault,relay,tip,valid>>
Next == Validate \/ Advance \/ Change \/ UNCHANGED vars
ReadyMatches == phase = "ready" => vault = marker /\ relay = witness /\ vault = relay
NoStaleIdentity == phase = "ready" => valid /\ ~revoked /\ pinned = tip
ProgressBound == marker = witness /\ vault <= marker /\ relay <= witness
=====================================================================

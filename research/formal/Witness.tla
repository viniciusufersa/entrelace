---------------------------- MODULE Witness ----------------------------
EXTENDS Naturals
CONSTANT N
VARIABLES leftSize, rightSize, leftRoot, rightRoot, leftValid, rightValid, result
vars == <<leftSize, rightSize, leftRoot, rightRoot, leftValid, rightValid, result>>
Init == /\ leftSize = 1 /\ rightSize = 1 /\ leftRoot = 0 /\ rightRoot = 0
        /\ leftValid = TRUE /\ rightValid = TRUE /\ result = "pending"
PublishLeft == /\ leftSize' \in 1..N /\ leftRoot' \in 0..1 /\ leftValid' \in BOOLEAN
               /\ result' = "pending"
               /\ UNCHANGED <<rightSize, rightRoot, rightValid>>
PublishRight == /\ rightSize' \in 1..N /\ rightRoot' \in 0..1 /\ rightValid' \in BOOLEAN
                /\ result' = "pending"
                /\ UNCHANGED <<leftSize, leftRoot, leftValid>>
Compare == /\ result = "pending"
           /\ result' = IF ~leftValid \/ ~rightValid THEN "invalid"
                        ELSE IF leftSize # rightSize THEN "unknown"
                        ELSE IF leftRoot = rightRoot THEN "match" ELSE "fork"
           /\ UNCHANGED <<leftSize, rightSize, leftRoot, rightRoot, leftValid, rightValid>>
Next == PublishLeft \/ PublishRight \/ Compare
ValidMatch == result = "match" => leftValid /\ rightValid /\ leftSize = rightSize /\ leftRoot = rightRoot
ValidFork == result = "fork" => leftValid /\ rightValid /\ leftSize = rightSize /\ leftRoot # rightRoot
UnknownSize == result = "unknown" => leftValid /\ rightValid /\ leftSize # rightSize
InvalidClosed == result = "invalid" => ~leftValid \/ ~rightValid
=============================================================================

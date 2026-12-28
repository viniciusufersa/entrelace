-------------------------- MODULE Outbox --------------------------
EXTENDS Naturals, Sequences, FiniteSets
CONSTANT N
VARIABLES disk, log, owner, pending, phase, view, used
vars == <<disk, log, owner, pending, phase, view, used>>
Tabs == {1,2}
Init == /\ disk = <<>> /\ log = <<>> /\ owner = 0 /\ pending = 0
        /\ phase = "idle" /\ view = [i \in Tabs |-> 0] /\ used = {}
Read(i) == /\ view' = [view EXCEPT ![i] = Len(disk)]
           /\ UNCHANGED <<disk,log,owner,pending,phase,used>>
Reserve(i) == /\ owner = 0 /\ pending = 0 /\ phase = "idle"
              /\ view[i] = Len(log) /\ Len(disk) = Len(log) /\ Len(log) < N
              /\ owner' = i /\ phase' = "reserved"
              /\ UNCHANGED <<view,log,disk,pending,used>>
Generate == /\ phase = "reserved" /\ phase' = "sealed"
            /\ used' = used \cup {Len(disk)+1}
            /\ UNCHANGED <<disk, log, owner, pending, view>>
Persist == /\ phase = "sealed" /\ view[owner] = Len(disk)
           /\ disk' = Append(disk, owner) /\ pending' = owner /\ phase' = "saved"
           /\ UNCHANGED <<log,owner,view,used>>
Publish == /\ phase = "saved" /\ owner = pending /\ pending # 0
           /\ log' = Append(log,pending) /\ owner' = 0 /\ phase' = "sent"
           /\ UNCHANGED <<pending,disk,view,used>>
Confirm == /\ phase = "sent" /\ pending' = 0 /\ phase' = "idle"
           /\ UNCHANGED <<disk,log,owner,view,used>>
Interrupt == /\ phase \in {"reserved","sealed"} /\ phase' = "blocked"
             /\ UNCHANGED <<disk,log,owner,pending,view,used>>
Restore == /\ Len(disk) > 0 /\ phase # "blocked"
           /\ disk' = SubSeq(disk,1,Len(disk)-1) /\ pending' = 0
           /\ phase' = "blocked" /\ UNCHANGED <<log,owner,view,used>>
Next == (\E i \in Tabs: Read(i) \/ Reserve(i)) \/ Generate \/ Persist
        \/ Publish \/ Confirm \/ Interrupt \/ Restore \/ UNCHANGED vars
NoReuse == phase = "reserved" => Len(disk)+1 \notin used
DurableBeforePublish == phase # "blocked" => log = SubSeq(disk,1,Len(log))
SinglePending == phase # "blocked" => Len(disk) <= Len(log)+1
UniqueGeneration == phase # "blocked" => Cardinality(used) =
                    Len(disk) + (IF phase = "sealed" THEN 1 ELSE 0)
====================================================================

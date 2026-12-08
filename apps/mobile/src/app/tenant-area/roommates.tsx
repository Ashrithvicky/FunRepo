import React from 'react';
import { Linking, View } from 'react-native';
import { QueryScreen } from '../../components/QueryScreen';
import { Avatar, Button, Card, Row, Txt } from '../../components/ui';
import { useRoommates } from '../../hooks/queries';
import { spacing } from '../../theme';

export default function Roommates() {
  const query = useRoommates();
  return (
    <QueryScreen query={query} isEmpty={(d) => d.length === 0} empty={{ icon: 'people-outline', title: 'No roommates', message: 'You are the only one in your room right now.' }}>
      {(roommates) => (
        <View style={{ gap: spacing.md }}>
          {roommates.map((mate) => (
            <Card key={mate.id}>
              <Row>
                <Avatar name={mate.name} />
                <View style={{ flex: 1 }}>
                  <Txt variant="heading">{mate.name}</Txt>
                  <Txt variant="caption">Bed {mate.bedNumber}</Txt>
                </View>
                {mate.phone ? <Button small variant="secondary" icon="call-outline" title="Call" onPress={() => Linking.openURL(`tel:${mate.phone}`)} /> : <Txt variant="caption">Phone not shared</Txt>}
              </Row>
            </Card>
          ))}
        </View>
      )}
    </QueryScreen>
  );
}
